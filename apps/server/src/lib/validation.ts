import { MAX_NAME_LEN } from '@video-chat-room/shared';

/**
 * Валидация и санитизация пользовательского ввода на сервере (TDD §10, PRD F-19/38, F-39).
 * Сервер — последняя линия обороны: клиентскую валидацию дублируем здесь.
 */

// Whitelist символов имени: буквы лат/кир, цифры, пробел и `-._`
// (TDD §14 TBD #1 — предложенный набор). Всё остальное вырезается.
const NAME_DISALLOWED = /[^A-Za-zЀ-ӿ0-9 ._-]/g;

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
