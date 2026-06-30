/**
 * Время сообщения в формате HH:MM (24-часовой) по локальному времени клиента (F-13).
 * `hour12: false` гарантирует ЧЧ:ММ без AM/PM даже в 12-часовых локалях (напр. en-US).
 * `ts` — серверное время (epoch ms).
 */
export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
