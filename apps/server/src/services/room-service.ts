import type {
  JoinAck,
  JoinErrorReason,
  MediaFlags,
  MediaStatePayloadS2C,
  SystemMessagePayloadS2C,
  UserJoinedPayloadS2C,
  UserLeftPayloadS2C,
} from '@video-chat-room/shared';

import { makeSystemMessage } from '../domain/message.js';
import { toParticipantInfo } from '../domain/participant.js';
import type { RoomManager } from '../domain/room-manager.js';
import { sanitizeName } from '../lib/validation.js';

/** Успешный вход — всё, что контроллеру нужно разослать (TDD §6.1). */
export interface JoinSuccess {
  ok: true;
  /** Sanitized-имя — контроллер кладёт его в socket.data. */
  name: string;
  /** Готовый ack для новичка (с флагом ok). */
  ack: Extract<JoinAck, { ok: true }>;
  /** Payload broadcast `user-joined` остальным. */
  joined: UserJoinedPayloadS2C;
  /** Системное сообщение о входе для broadcast остальным. */
  system: SystemMessagePayloadS2C;
}

export type JoinOutcome = JoinSuccess | { ok: false; reason: JoinErrorReason };

export interface LeaveOutcome {
  left: UserLeftPayloadS2C;
  /** null, если комната опустела (некому показать и негде хранить). */
  system: SystemMessagePayloadS2C | null;
}

export type MediaOutcome = { ok: true; broadcast: MediaStatePayloadS2C } | { ok: false };

/**
 * Оркестрация домена «комната»: валидация имени, лимит участников, история,
 * системные сообщения. Транспорт (socket.io) сюда не проникает — методы
 * возвращают чистые данные, которые контроллер рассылает.
 */
export class RoomService {
  constructor(private readonly rooms: RoomManager) {}

  /** Вход: sanitize → атомарный лимит → ack-снимок → системное сообщение. */
  join(roomId: string, socketId: string, rawName: unknown): JoinOutcome {
    const name = sanitizeName(rawName);
    if (!name) return { ok: false, reason: 'INVALID_NAME' };

    const result = this.rooms.join(roomId, socketId, name);
    if (!result.ok) return { ok: false, reason: result.reason };

    const self = result.room.get(socketId);
    if (!self) return { ok: false, reason: 'ROOM_FULL' };

    // Снимок истории ДО системного сообщения о входе — новичок не видит сообщение
    // о собственном присоединении (порядок сохранён из исходного обработчика).
    const ack: Extract<JoinAck, { ok: true }> = {
      ok: true,
      selfId: socketId,
      participants: result.room.list().map(toParticipantInfo),
      messages: [...result.room.messages],
    };

    const sys = makeSystemMessage(`${name} присоединился к комнате`);
    result.room.pushMessage(sys);

    return {
      ok: true,
      name,
      ack,
      joined: toParticipantInfo(self),
      system: { id: sys.id, text: sys.text, ts: sys.ts },
    };
  }

  /** Выход: удалить участника; системное сообщение — только если комната ещё жива. */
  leave(roomId: string, socketId: string, displayName: string | undefined): LeaveOutcome {
    const name = displayName ?? 'Участник';
    this.rooms.leave(roomId, socketId);

    const room = this.rooms.getRoom(roomId);
    if (!room) return { left: { id: socketId }, system: null };

    const sys = makeSystemMessage(`${name} покинул комнату`);
    room.pushMessage(sys);
    return { left: { id: socketId }, system: { id: sys.id, text: sys.text, ts: sys.ts } };
  }

  /** Обновить медиа-флаги участника. `ok: false`, если участника нет в комнате. */
  setMediaState(roomId: string, socketId: string, flags: MediaFlags): MediaOutcome {
    const participant = this.rooms.getRoom(roomId)?.get(socketId);
    if (!participant) return { ok: false };

    participant.micEnabled = flags.micEnabled;
    participant.cameraEnabled = flags.cameraEnabled;
    return { ok: true, broadcast: { id: socketId, ...flags } };
  }
}
