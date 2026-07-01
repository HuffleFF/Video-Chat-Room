import { useCallback, useEffect, useRef, useState } from 'react';

import type { MediaFlags } from '@video-chat-room/shared';

/**
 * Желаемые параметры видеозахвата (F-06; качество на усмотрение разработчика, PRD §Non-Goals).
 * Только `ideal` — это подсказки, а не жёсткие требования: браузер отдаст ближайшее
 * поддерживаемое и НЕ бросит OverconstrainedError, поэтому fallback-логика не срабатывает зря.
 */
const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30 },
};

/** Подсказка кодеку: приоритет плавности движения (типичный кейс видеозвонка). */
function hintVideoTrack(track: MediaStreamTrack): void {
  track.contentHint = 'motion';
}

/** Категория ошибки доступа к медиаустройствам (для понятного UX). */
export type LocalMediaError = 'denied' | 'notfound' | 'novideo' | 'other';

/** Сопоставить ошибку getUserMedia с понятной причиной (DOMException.name). */
function classifyMediaError(err: unknown): LocalMediaError {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') return 'denied';
    if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') return 'notfound';
  }
  return 'other';
}

export interface UseLocalMediaOptions {
  /** Вызывается при изменении флагов — потребитель шлёт media-state на сервер. */
  onMediaState?: (flags: MediaFlags) => void;
  /**
   * Вызывается при смене локального видеотрека (новый трек при включении камеры,
   * null при выключении/потере). PeerConnectionManager (задача 11) делает replaceTrack.
   */
  onVideoTrackChanged?: (track: MediaStreamTrack | null) => void;
  /** Аналогично для аудио: новый трек при позднем включении микрофона. */
  onAudioTrackChanged?: (track: MediaStreamTrack | null) => void;
}

/** Устройство, доступ к которому заблокирован при попытке включить (для уведомления). */
export type BlockedDevice = 'mic' | 'camera';

export interface LocalMedia {
  /** Локальный медиапоток (камера+микрофон) или null, если доступа нет. */
  stream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  error: LocalMediaError | null;
  /** Устройство, которое не удалось включить из-за блокировки (для уведомления). */
  deviceBlocked: BlockedDevice | null;
  toggleMic: () => void;
  toggleCamera: () => Promise<void>;
  /** Скрыть уведомление о блокировке устройства. */
  clearDeviceBlocked: () => void;
}

/**
 * Хук локальных камеры/микрофона (PRD US-6/US-7/US-12, TDD §7.3).
 * Медиа включены по умолчанию; тумблеры меняют состояние и шлют media-state.
 */
export function useLocalMedia(options: UseLocalMediaOptions = {}): LocalMedia {
  const streamRef = useRef<MediaStream | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [error, setError] = useState<LocalMediaError | null>(null);
  const [deviceBlocked, setDeviceBlocked] = useState<BlockedDevice | null>(null);
  const clearDeviceBlocked = useCallback(() => setDeviceBlocked(null), []);

  // Рефы-зеркала флагов: emit media-state читает актуальные значения без устаревших замыканий.
  const micRef = useRef(false);
  const camRef = useRef(false);
  const applyMic = useCallback((v: boolean) => {
    micRef.current = v;
    setMicEnabled(v);
  }, []);
  const applyCam = useCallback((v: boolean) => {
    camRef.current = v;
    setCameraEnabled(v);
  }, []);

  // Колбэки потребителя держим в рефах — обработчики/тумблеры остаются стабильными.
  const onMediaStateRef = useRef(options.onMediaState);
  const onVideoTrackChangedRef = useRef(options.onVideoTrackChanged);
  const onAudioTrackChangedRef = useRef(options.onAudioTrackChanged);
  useEffect(() => {
    onMediaStateRef.current = options.onMediaState;
    onVideoTrackChangedRef.current = options.onVideoTrackChanged;
    onAudioTrackChangedRef.current = options.onAudioTrackChanged;
  });

  const emitMediaState = useCallback(() => {
    onMediaStateRef.current?.({ micEnabled: micRef.current, cameraEnabled: camRef.current });
  }, []);
  const notifyVideoTrack = useCallback((track: MediaStreamTrack | null) => {
    onVideoTrackChangedRef.current?.(track);
  }, []);
  const notifyAudioTrack = useCallback((track: MediaStreamTrack | null) => {
    onAudioTrackChangedRef.current?.(track);
  }, []);

  // 10.5 — потеря устройства: трек завершился сам (выдернули камеру, отозвали доступ).
  const wireEnded = useCallback(
    (track: MediaStreamTrack) => {
      track.addEventListener(
        'ended',
        () => {
          if (track.kind === 'video') {
            streamRef.current?.removeTrack(track);
            notifyVideoTrack(null);
            applyCam(false);
          } else {
            applyMic(false);
          }
          emitMediaState();
        },
        { once: true },
      );
    },
    [applyCam, applyMic, emitMediaState, notifyVideoTrack],
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      // 1) пытаемся получить и камеру, и микрофон.
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: VIDEO_CONSTRAINTS,
        });
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = media;
        setStream(media);
        media.getVideoTracks().forEach(hintVideoTrack);
        media.getTracks().forEach(wireEnded);
        applyMic(true);
        applyCam(true);
        // media-state не шлём здесь: начальное состояние отправляет потребитель после join.
        return;
      } catch (fullErr) {
        if (cancelled) return;

        // 2) fallback: только микрофон (камера могла быть запрещена/отсутствовать) —
        //    остаёмся в комнате с выключенной камерой (PRD US-12, F-33).
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (cancelled) {
            audioOnly.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = audioOnly;
          setStream(audioOnly);
          audioOnly.getTracks().forEach(wireEnded);
          applyMic(true);
          applyCam(false);
          setError('novideo');
          return;
        } catch {
          if (cancelled) return;
          // 3) доступа нет вовсе — остаёмся в комнате без устройств.
          applyMic(false);
          applyCam(false);
          setError(classifyMediaError(fullErr));
        }
      }
    })();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [applyMic, applyCam, wireEnded]);

  // 10.2 — микрофон: если трек есть — дешёвый тумблер через enabled; если трека нет
  // (доступ не был получен) и включаем — пытаемся взять микрофон заново, а при
  // блокировке в браузере показываем уведомление.
  const toggleMic = useCallback(async (): Promise<void> => {
    const audioTrack = streamRef.current?.getAudioTracks()[0];
    if (audioTrack) {
      const next = !audioTrack.enabled;
      audioTrack.enabled = next;
      applyMic(next);
      emitMediaState();
      return;
    }

    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      const newTrack = media.getAudioTracks()[0];
      if (!newTrack) return;

      if (streamRef.current) {
        streamRef.current.addTrack(newTrack);
      } else {
        streamRef.current = media;
        setStream(media);
      }
      wireEnded(newTrack);
      notifyAudioTrack(newTrack);
      applyMic(true);
      emitMediaState();
    } catch {
      setDeviceBlocked('mic');
    }
  }, [applyMic, emitMediaState, notifyAudioTrack, wireEnded]);

  // 10.3 — камера: при выключении ОСВОБОЖДАЕМ устройство (stop + replaceTrack(null)),
  // чтобы гасла лампочка; при включении заново берём камеру и подменяем трек у пиров.
  const toggleCamera = useCallback(async (): Promise<void> => {
    if (camRef.current) {
      const videoTrack = streamRef.current?.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.stop();
        streamRef.current?.removeTrack(videoTrack);
      }
      notifyVideoTrack(null);
      applyCam(false);
      emitMediaState();
      return;
    }

    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: VIDEO_CONSTRAINTS });
      const newTrack = media.getVideoTracks()[0];
      if (!newTrack) return;
      hintVideoTrack(newTrack);

      if (streamRef.current) {
        streamRef.current.addTrack(newTrack);
      } else {
        streamRef.current = media;
        setStream(media);
      }
      wireEnded(newTrack);
      notifyVideoTrack(newTrack);
      applyCam(true);
      emitMediaState();
    } catch {
      // Не удалось включить камеру (чаще всего — доступ заблокирован в браузере).
      setDeviceBlocked('camera');
    }
  }, [applyCam, emitMediaState, notifyVideoTrack, wireEnded]);

  return {
    stream,
    micEnabled,
    cameraEnabled,
    error,
    deviceBlocked,
    toggleMic,
    toggleCamera,
    clearDeviceBlocked,
  };
}
