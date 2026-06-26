import { createServer } from 'node:http';

import express from 'express';
import { Server } from 'socket.io';

import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@video-chat-room/shared';

import { config } from './config.js';

// Express-приложение (раздача статики/health добавляется в 3.3).
const app = express();

// HTTP-сервер поверх Express — нужен, чтобы Socket.io разделял тот же порт.
const httpServer = createServer(app);

// Socket.io, типизированный контрактами из packages/shared. CORS-origin — из env (CLIENT_ORIGIN).
const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>(httpServer, {
  cors: {
    origin: config.clientOrigin,
    methods: ['GET', 'POST'],
  },
});

io.on('connection', (socket) => {
  // Полноценные обработчики событий — задача 6; пока только лог подключения.
  console.log(`[socket] connected: ${socket.id}`);

  socket.on('disconnect', (reason) => {
    console.log(`[socket] disconnected: ${socket.id} (${reason})`);
  });
});

httpServer.listen(config.port, () => {
  console.log(
    `[server] listening on http://localhost:${config.port} (env=${config.nodeEnv})`,
  );
});
