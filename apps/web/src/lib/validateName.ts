import { MAX_NAME_LEN } from '@video-chat-room/shared';

/**
 * Клиентская валидация отображаемого имени (PRD F-01/F-19, US-1).
 * Зеркалит серверную проверку (sanitizeName), но для UX возвращает понятную причину,
 * а не молча вырезает символы. Whitelist согласован с сервером: лат/кир, цифры, пробел, `-._`.
 */
const NAME_ALLOWED = /^[A-Za-zЀ-ӿ0-9 ._-]*$/u;

export interface NameValidation {
  ok: boolean;
  reason?: string;
}

export function validateDisplayName(raw: string): NameValidation {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'Введите имя' };
  if (trimmed.length > MAX_NAME_LEN) {
    return { ok: false, reason: `Имя не длиннее ${MAX_NAME_LEN} символов` };
  }
  if (!NAME_ALLOWED.test(raw)) {
    return { ok: false, reason: 'Допустимы буквы, цифры, пробел и - . _' };
  }
  return { ok: true };
}
