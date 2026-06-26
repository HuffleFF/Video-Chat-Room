import { MAX_MESSAGE_LEN, MAX_NAME_LEN } from '@video-chat-room/shared';

/**
 * Валидация и санитизация пользовательского ввода на сервере (TDD §10, PRD F-19/38, F-39).
 * Сервер — последняя линия обороны: клиентскую валидацию дублируем здесь.
 */

// Whitelist символов имени: буквы лат/кир, цифры, пробел и `-._`
// (TDD §14 TBD #1 — предложенный набор). Всё остальное вырезается.
const NAME_DISALLOWED = /[^A-Za-zЀ-ӿ0-9 ._-]/gu;

/**
 * Нормализовать и проверить отображаемое имя.
 * Вырезает запрещённые символы, схлопывает пробелы, обрезает по краям;
 * усекает до MAX_NAME_LEN. Возвращает `null`, если после очистки имя пустое
 * (тогда обработчик отвечает `INVALID_NAME`).
 */
export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(NAME_DISALLOWED, '').replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return null;
  return cleaned.length > MAX_NAME_LEN ? cleaned.slice(0, MAX_NAME_LEN) : cleaned;
}

// Управляющие символы (Unicode-категория Cc: C0/C1/DEL) — вырезаем; чат однострочный.
const CONTROL_CHARS = /\p{Cc}/gu;

/** Результат валидации сообщения чата. */
export type MessageValidation = { ok: true; text: string } | { ok: false };

/**
 * Проверить и очистить текст сообщения чата.
 * Убирает управляющие символы, схлопывает пробелы, обрезает по краям.
 * Отклоняет пустое (после trim) и превышающее MAX_MESSAGE_LEN (PRD F-39/F-40, TDD §10).
 * XSS не фильтруем здесь намеренно — клиент рендерит текст без `dangerouslySetInnerHTML`.
 */
export function validateMessage(raw: unknown): MessageValidation {
  if (typeof raw !== 'string') return { ok: false };
  const text = raw.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (text.length === 0) return { ok: false };
  if (text.length > MAX_MESSAGE_LEN) return { ok: false };
  return { ok: true, text };
}
