import type { Participant, ParticipantInfo } from '@video-chat-room/shared';

/**
 * Доменный слой: участник комнаты. Тип `Participant` — из packages/shared (единый контракт).
 * Здесь только фабрика и конверсия в публичное «проводное» представление.
 */

/**
 * Создать участника. Микрофон и камера включены по умолчанию (PRD F-06, TDD §7.3);
 * `joinedAt` — серверное время входа.
 */
export function makeParticipant(socketId: string, displayName: string): Participant {
  return {
    socketId,
    displayName,
    micEnabled: true,
    cameraEnabled: true,
    joinedAt: Date.now(),
  };
}

/** Преобразовать к публичному виду для отправки клиентам (`socketId` → `id`). */
export function toParticipantInfo(p: Participant): ParticipantInfo {
  return {
    id: p.socketId,
    name: p.displayName,
    micEnabled: p.micEnabled,
    cameraEnabled: p.cameraEnabled,
  };
}
