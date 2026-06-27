import { STUN_URLS } from '@video-chat-room/shared';

/**
 * ICE-серверы для WebRTC (TDD §1, §13). По умолчанию — публичный Google STUN из shared.
 * Можно переопределить через VITE_STUN_URLS (список URL через запятую). TURN не используется.
 */
export function getIceServers(): RTCIceServer[] {
  const fromEnv = import.meta.env.VITE_STUN_URLS as string | undefined;
  const urls = fromEnv
    ? fromEnv
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [...STUN_URLS];
  return [{ urls }];
}
