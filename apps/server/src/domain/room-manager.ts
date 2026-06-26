import { MAX_PARTICIPANTS } from '@video-chat-room/shared';
import type { JoinErrorReason } from '@video-chat-room/shared';

import { makeParticipant } from './participant.js';
import { Room } from './room.js';

/** Результат попытки входа в комнату. */
export type JoinResult = { ok: true; room: Room } | { ok: false; reason: JoinErrorReason };

/**
 * In-memory реестр комнат (TDD §3, §4). Ленивое создание комнаты при первом входе,
 * атомарная проверка лимита участников.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  /** Получить существующую комнату (без создания). */
  getRoom(roomId: string): Room | undefined {
    return this.rooms.get(roomId);
  }

  /** Ленивое создание: вернуть существующую комнату или создать новую пустую. */
  private getOrCreate(roomId: string): Room {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = new Room(roomId);
      this.rooms.set(roomId, room);
    }
    return room;
  }

  /**
   * Войти в комнату. Проверка лимита и вставка участника выполняются **синхронно,
   * без await между ними** — Node однопоточен, поэтому критическая секция не прерывается,
   * и две одновременные попытки занять последний слот сериализуются (PRD F-05, US-5, TDD §6).
   *
   * Комната создаётся лениво только при наличии слота, поэтому пустых «осиротевших»
   * комнат после ROOM_FULL не возникает (полная комната всегда уже существует).
   */
  join(roomId: string, socketId: string, displayName: string): JoinResult {
    const room = this.getOrCreate(roomId);
    if (room.size >= MAX_PARTICIPANTS) {
      return { ok: false, reason: 'ROOM_FULL' };
    }
    room.add(makeParticipant(socketId, displayName));
    return { ok: true, room };
  }

  /**
   * Выйти из комнаты: удалить участника. Если комната опустела (`size === 0`),
   * она вместе с id и историей чата немедленно удаляется из памяти (TDD §3, PRD F-09/F-25)
   * — тогда возвращается `undefined`. Иначе возвращается оставшаяся комната.
   */
  leave(roomId: string, socketId: string): Room | undefined {
    const room = this.rooms.get(roomId);
    if (!room) return undefined;
    room.remove(socketId);
    if (room.isEmpty()) {
      this.rooms.delete(roomId);
      return undefined;
    }
    return room;
  }

  /** Количество активных комнат (для логов/диагностики). */
  get roomCount(): number {
    return this.rooms.size;
  }
}
