import { createServer, type Server as HttpServer } from 'node:http';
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
import { ChatService } from './services/chat-service.js';
import { RoomService } from './services/room-service.js';
import { registerSocketHandlers } from './socket/handlers.js';

type AppIo = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export interface AppServer {
  httpServer: HttpServer;
  io: AppIo;
}

/**
 * Собрать сервер (Express + статика/health + Socket.io + обработчики), но НЕ слушать порт.
 * Слушание — в index.ts (прод) и в интеграционных тестах (эфемерный порт).
 */
export function createAppServer(): AppServer {
  const app = express();
  const httpServer = createServer(app);

  const io: AppIo = new Server(httpServer, {
    cors: { origin: config.clientOrigin, methods: ['GET', 'POST'] },
  });

  // Путь к собранному клиенту: apps/server/{dist|src} → ../../web/dist.
  const serverDir = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = path.resolve(serverDir, '../../web/dist');

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  app.use(express.static(clientDist));

  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'), (err) => {
      if (err) res.status(404).send('Client build not found');
    });
  });

  // Домен (in-memory реестр комнат) → сервисы оркестрации → контроллер сокетов.
  const roomManager = new RoomManager();
  registerSocketHandlers(io, {
    rooms: new RoomService(roomManager),
    chat: new ChatService(roomManager),
  });

  return { httpServer, io };
}
