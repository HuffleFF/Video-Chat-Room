import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';
import { Server } from 'socket.io';

import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@video-chat-room/shared';

import { config } from './config.js';
import { RoomManager } from './domain/room-manager.js';
import { registerSocketHandlers } from './socket/handlers.js';

// Express-приложение (раздача статики/health добавляется в 3.3).
const app = express();

// HTTP-сервер поверх Express — нужен, чтобы Socket.io разделял тот же порт.
const httpServer = createServer(app);

// Socket.io, типизированный контрактами из packages/shared. CORS-origin — из env (CLIENT_ORIGIN).
const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(
  httpServer,
  {
    cors: {
      origin: config.clientOrigin,
      methods: ['GET', 'POST'],
    },
  },
);

// Путь к собранному клиенту (apps/web/dist) — от расположения этого файла,
// одинаково из dist (build) и из src (tsx dev): apps/server/{dist|src} → ../../web/dist.
const serverDir = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(serverDir, '../../web/dist');

// Health-эндпоинт — регистрируем до статики/SPA-фолбэка, чтобы его не перехватил `*`.
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Раздача собранного клиента (если он есть — сборка клиента это задача 7).
app.use(express.static(clientDist));

// SPA-фолбэк: любые прочие GET отдают index.html (клиентский роутинг /room/:roomId).
// Запросы к /socket.io обрабатывает Socket.io на уровне http-сервера и сюда не попадают.
app.get('*', (_req, res) => {
  res.sendFile(path.join(clientDist, 'index.html'), (err) => {
    if (err) res.status(404).send('Client build not found');
  });
});

// Доменный реестр комнат (in-memory) и подписка Socket.io-обработчиков.
const rooms = new RoomManager();
registerSocketHandlers(io, rooms);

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
