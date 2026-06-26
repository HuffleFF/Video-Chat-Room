import type { ChatMessage, Participant } from '@video-chat-room/shared';

/**
 * Комната — in-memory доменная сущность (TDD §3, §5). Без БД/персистентности:
 * участники и история чата живут только пока существует объект Room.
 */
export class Room {
  readonly id: string;
  /** Ключ — socketId участника. */
  readonly participants = new Map<string, Participant>();
  /** История сообщений текущей жизни комнаты (PRD F-14). */
  readonly messages: ChatMessage[] = [];
  readonly createdAt: number;

  constructor(id: string) {
    this.id = id;
    this.createdAt = Date.now();
  }

  add(participant: Participant): void {
    this.participants.set(participant.socketId, participant);
  }

  remove(socketId: string): boolean {
    return this.participants.delete(socketId);
  }

  get(socketId: string): Participant | undefined {
    return this.participants.get(socketId);
  }

  list(): Participant[] {
    return [...this.participants.values()];
  }

  pushMessage(message: ChatMessage): void {
    this.messages.push(message);
  }

  get size(): number {
    return this.participants.size;
  }

  isEmpty(): boolean {
    return this.participants.size === 0;
  }
}
