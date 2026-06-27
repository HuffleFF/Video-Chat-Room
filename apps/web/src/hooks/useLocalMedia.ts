import { useEffect, useRef, useState } from 'react';

/** Категория ошибки доступа к медиаустройствам (для понятного UX). */
export type LocalMediaError = 'denied' | 'notfound' | 'novideo' | 'other';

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
 * 10.1: запрашивает getUserMedia при монтировании (медиа включены по умолчанию),
 * освобождает устройства при размонтировании. Тумблеры — в 10.2/10.3.
 */
export function useLocalMedia(): LocalMedia {
  const streamRef = useRef<MediaStream | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [error, setError] = useState<LocalMediaError | null>(null);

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
        setMicEnabled(true);
        setCameraEnabled(true);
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
  }, []);

  // Заглушки тумблеров — реализуются в 10.2 (микрофон) и 10.3 (камера).
  const toggleMic = (): void => {};
  const toggleCamera = async (): Promise<void> => {};

  return { stream, micEnabled, cameraEnabled, error, toggleMic, toggleCamera };
}
