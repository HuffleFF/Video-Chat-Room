import { createAppServer } from './app.js';
import { config } from './config.js';

const { httpServer, io } = createAppServer();

httpServer.listen(config.port, () => {
  console.log(`[server] listening on http://localhost:${config.port} (env=${config.nodeEnv})`);
});

// Базовый graceful shutdown: закрываем Socket.io (и вместе с ним http-сервер),
// даём активным соединениям завершиться; форсируем выход, если затянулось.
let shuttingDown = false;
function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal} received, shutting down...`);

  io.close(() => {
    console.log('[server] closed gracefully');
    process.exit(0);
  });

  setTimeout(() => {
    console.error('[server] forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => shutdown(signal));
}
