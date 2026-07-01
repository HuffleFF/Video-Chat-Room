import { randomUUID } from 'node:crypto';

import type { ChatMessage } from '@video-chat-room/shared';

/**
 * Фабрики сообщений чата (доменный слой, рядом с participant.ts).
 * `id` — UUID, `ts` — серверное время. Системные сообщения (вход/выход) — без
 * авторства; пользовательские — с `authorName`.
 */

export function makeSystemMessage(text: string): ChatMessage {
  return { id: randomUUID(), kind: 'system', text, ts: Date.now() };
}

export function makeUserMessage(authorId: string, authorName: string, text: string): ChatMessage {
  return { id: randomUUID(), kind: 'user', authorId, authorName, text, ts: Date.now() };
}
