import type { ChatMessagePayloadS2C } from '@video-chat-room/shared';

import { makeUserMessage } from '../domain/message.js';
import type { RoomManager } from '../domain/room-manager.js';
import { ChatThrottle } from '../lib/throttle.js';
import { validateMessage } from '../lib/validation.js';

/** Исход обработки сообщения чата (контроллер решает, что слать). */
export type ChatOutcome =
  | { status: 'ok'; message: ChatMessagePayloadS2C }
  | { status: 'invalid' } // не прошло валидацию → server-error
  | { status: 'throttled' } // анти-флуд → молча отбросить
  | { status: 'dropped' }; // комнаты нет → молча отбросить

/**
 * Оркестрация чата: анти-флуд (throttle на сокет), валидация текста и запись в
 * историю комнаты. Транспорт сюда не проникает — broadcast делает контроллер.
 */
export class ChatService {
  /** Один throttle на сокет; жизненный цикл — register/forget из контроллера. */
  private readonly throttles = new Map<string, ChatThrottle>();

  constructor(private readonly rooms: RoomManager) {}

  /** Зарегистрировать сокет при подключении. */
  register(socketId: string): void {
    this.throttles.set(socketId, new ChatThrottle());
  }

  /** Забыть сокет при отключении. */
  forget(socketId: string): void {
    this.throttles.delete(socketId);
  }

  /**
   * Обработать сообщение: throttle → валидация → запись в историю.
   * Порядок проверок сохранён из исходного обработчика (TDD §6.3).
   */
  handle(roomId: string, socketId: string, authorName: string, rawText: unknown): ChatOutcome {
    if (this.throttles.get(socketId)?.tryConsume() === false) return { status: 'throttled' };

    const valid = validateMessage(rawText);
    if (!valid.ok) return { status: 'invalid' };

    const room = this.rooms.getRoom(roomId);
    if (!room) return { status: 'dropped' };

    const msg = makeUserMessage(socketId, authorName, valid.text);
    room.pushMessage(msg);
    return {
      status: 'ok',
      message: { id: msg.id, authorId: socketId, authorName, text: msg.text, ts: msg.ts },
    };
  }
}
