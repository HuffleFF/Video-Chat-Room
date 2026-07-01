import type { ChatMessage } from '@video-chat-room/shared';

/**
 * Порядковые номера авторов для различения одинаковых ников (US-9).
 * Возвращает Map authorId → номер, но только для тех имён, под которыми
 * писали ≥2 разных участника. Порядок — по первому появлению в чате.
 *
 * Номер вычисляется динамически из истории при каждом рендере — он не
 * «назначается» в момент входа и появляется ровно тогда, когда возникает
 * коллизия (оба тёзки уже написали хотя бы по сообщению).
 */
export function computeAuthorTags(messages: ChatMessage[]): Map<string, number> {
  const idsByName = new Map<string, string[]>();
  for (const m of messages) {
    if (m.kind !== 'user' || !m.authorId || !m.authorName) continue;
    const ids = idsByName.get(m.authorName) ?? [];
    if (!ids.includes(m.authorId)) ids.push(m.authorId);
    idsByName.set(m.authorName, ids);
  }
  const tags = new Map<string, number>();
  for (const ids of idsByName.values()) {
    if (ids.length < 2) continue; // ник уникален — номер не нужен
    ids.forEach((id, i) => tags.set(id, i + 1));
  }
  return tags;
}
