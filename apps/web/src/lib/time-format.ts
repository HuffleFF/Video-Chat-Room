/**
 * Время сообщения в формате HH:MM в локали пользователя (F-13).
 * `ts` — серверное время (epoch ms).
 */
export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
