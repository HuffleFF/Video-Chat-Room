/**
 * Конфигурация сервера из переменных окружения (TDD §12).
 * Без секретов и БД — только порт, окружение и CORS-origin клиента.
 */

function parsePort(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : fallback;
}

/**
 * CORS-origin для Socket.io.
 * - в проде задаётся явно через CLIENT_ORIGIN (можно список через запятую);
 * - в dev по умолчанию `'*'` (клиент Vite на другом порту).
 */
function parseOrigin(value: string | undefined): string | string[] {
  if (!value) return '*';
  const list = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length <= 1 ? (list[0] ?? '*') : list;
}

export const config = {
  port: parsePort(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  clientOrigin: parseOrigin(process.env.CLIENT_ORIGIN),
} as const;

export const isProduction = config.nodeEnv === 'production';
