/**
 * Проверка поддержки WebRTC в браузере (PRD F-36, TDD §8).
 * Нужны RTCPeerConnection (P2P) и getUserMedia (доступ к камере/микрофону).
 * Значение статично на момент загрузки — обычной функции достаточно, хук не нужен.
 */
export function isWebRTCSupported(): boolean {
  const hasPeerConnection = typeof window !== 'undefined' && 'RTCPeerConnection' in window;
  const hasGetUserMedia =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
  return hasPeerConnection && hasGetUserMedia;
}
