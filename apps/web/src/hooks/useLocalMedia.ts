import { useCallback, useEffect, useRef, useState } from 'react';

import type { MediaFlags } from '@video-chat-room/shared';

/** Категория ошибки доступа к медиаустройствам (для понятного UX). */
export type LocalMediaError = 'denied' | 'notfound' | 'novideo' | 'other';

export interface UseLocalMediaOptions {
  /** Вызывается при изменении флагов — потребитель шлёт media-state на сервер. */
  onMediaState?: (flags: MediaFlags) => void;
}

export interface LocalMedia {
  /** Локальный медиапоток (камера+микрофон) или null, если доступа нет. */
  stream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  error: LocalMediaError | null;
  toggleMic: () => void;
  toggleCamera: () => Promise<void>;
}

/**
 * Хук локальных камеры/микрофона (PRD US-6/US-7/US-12, TDD §7.3).
 * Медиа включены по умолчанию; тумблеры меняют состояние и шлют media-state.
 */
export function useLocalMedia(options: UseLocalMediaOptions = {}): LocalMedia {
  const { onMediaState } = options;

  const streamRef = useRef<MediaStream | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [error, setError] = useState<LocalMediaError | null>(null);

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

  const emitMediaState = useCallback(() => {
    onMediaState?.({ micEnabled: micRef.current, cameraEnabled: camRef.current });
  }, [onMediaState]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = media;
        setStream(media);
        applyMic(true);
        applyCam(true);
        // media-state не шлём: сервер по умолчанию ставит оба флага true при join.
      } catch {
        if (cancelled) return;
        // Детализация причины и fallback (остаёмся в комнате) — в 10.4.
        setError('other');
      }
    })();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [applyMic, applyCam]);

  // 10.2 — микрофон: дешёвый тумблер через enabled (трек/устройство не освобождаем).
  const toggleMic = useCallback((): void => {
    const audioTrack = streamRef.current?.getAudioTracks()[0];
    if (!audioTrack) return;
    const next = !audioTrack.enabled;
    audioTrack.enabled = next;
    applyMic(next);
    emitMediaState();
  }, [applyMic, emitMediaState]);

  // Заглушка камеры — реализуется в 10.3.
  const toggleCamera = useCallback(async (): Promise<void> => {}, []);

  return { stream, micEnabled, cameraEnabled, error, toggleMic, toggleCamera };
}
