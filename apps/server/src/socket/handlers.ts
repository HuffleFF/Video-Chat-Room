import type { Server, Socket } from 'socket.io';

import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@video-chat-room/shared';

import type { ChatService } from '../services/chat-service.js';
import type { RoomService } from '../services/room-service.js';

type IO = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type IOSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

/** Сервисы доменной оркестрации, внедряемые из app.ts. */
export interface SocketServices {
  rooms: RoomService;
  chat: ChatService;
}

/**
 * Контроллер Socket.io (TDD §6, §7): только транспорт — принять событие, передать
 * данные в сервис, разослать результат. Вся доменная логика — в services/.
 */
export function registerSocketHandlers(io: IO, services: SocketServices): void {
  const { rooms, chat } = services;

  io.on('connection', (socket: IOSocket) => {
    chat.register(socket.id);
    console.log(`[socket] connected: ${socket.id}`);

    // 6.1 — вход в комнату.
    socket.on('join-room', ({ roomId, displayName }, ack) => {
      const outcome = rooms.join(roomId, socket.id, displayName);
      if (!outcome.ok) {
        ack({ ok: false, reason: outcome.reason });
        return;
      }

      socket.data.roomId = roomId;
      socket.data.displayName = outcome.name;
      void socket.join(roomId);

      ack(outcome.ack);
      socket.to(roomId).emit('user-joined', outcome.joined);
      socket.to(roomId).emit('system-message', outcome.system);
    });

    // 6.2 — relay сигналинга 1:1. Чистый транспорт без домена → без сервиса:
    // подставляем отправителя `from` и адресуем получателю `to`.
    socket.on('signal-offer', ({ to, sdp }) => {
      io.to(to).emit('signal-offer', { from: socket.id, sdp });
    });
    socket.on('signal-answer', ({ to, sdp }) => {
      io.to(to).emit('signal-answer', { from: socket.id, sdp });
    });
    socket.on('signal-ice', ({ to, candidate }) => {
      io.to(to).emit('signal-ice', { from: socket.id, candidate });
    });

    // Запрос качества (receiver-driven): получатель просит отправителя `to` слать
    // ему видео в нужном тире. Чистый relay без домена, как и сигналинг.
    socket.on('request-quality', ({ to, tier }) => {
      io.to(to).emit('request-quality', { from: socket.id, tier });
    });

    // 6.3 — чат.
    socket.on('chat-message', ({ text }) => {
      const roomId = socket.data.roomId;
      const authorName = socket.data.displayName;
      if (!roomId || !authorName) return; // не в комнате — игнорируем

      const outcome = chat.handle(roomId, socket.id, authorName, text);
      if (outcome.status === 'invalid') {
        socket.emit('server-error', { code: 'INVALID_MESSAGE', message: 'Некорректное сообщение' });
      } else if (outcome.status === 'ok') {
        io.to(roomId).emit('chat-message', outcome.message);
      }
    });

    // 6.4 — медиа-статус.
    socket.on('media-state', (flags) => {
      const roomId = socket.data.roomId;
      if (!roomId) return;
      const outcome = rooms.setMediaState(roomId, socket.id, flags);
      if (outcome.ok) socket.to(roomId).emit('media-state', outcome.broadcast);
    });

    // 6.5 — выход (общий для leave-room и disconnect).
    function leaveCurrentRoom(): void {
      const roomId = socket.data.roomId;
      if (!roomId) return;

      const outcome = rooms.leave(roomId, socket.id, socket.data.displayName);
      void socket.leave(roomId);
      socket.data.roomId = undefined;

      socket.to(roomId).emit('user-left', outcome.left);
      if (outcome.system) socket.to(roomId).emit('system-message', outcome.system);
    }

    socket.on('leave-room', leaveCurrentRoom);

    socket.on('disconnect', () => {
      leaveCurrentRoom();
      chat.forget(socket.id);
      console.log(`[socket] disconnected: ${socket.id}`);
    });
  });
}
