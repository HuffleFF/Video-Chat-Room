import { randomUUID } from 'node:crypto';

import type { Server, Socket } from 'socket.io';

import type {
  ChatMessage,
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@video-chat-room/shared';

import { toParticipantInfo } from '../domain/participant.js';
import { RoomManager } from '../domain/room-manager.js';
import { ChatThrottle } from '../lib/throttle.js';
import { sanitizeName } from '../lib/validation.js';

type IO = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type IOSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

/** Системное сообщение (вход/выход): только текст, без авторства. */
function makeSystemMessage(text: string): ChatMessage {
  return { id: randomUUID(), kind: 'system', text, ts: Date.now() };
}

/**
 * Подписать обработчики Socket.io: маршрутизация событий → доменные методы,
 * relay сигналинга 1:1, broadcast чата/системных событий в комнату (TDD §6, §7).
 */
export function registerSocketHandlers(io: IO, rooms: RoomManager): void {
  // Один throttle на сокет (анти-флуд чата).
  const throttles = new Map<string, ChatThrottle>();

  io.on('connection', (socket: IOSocket) => {
    throttles.set(socket.id, new ChatThrottle());
    console.log(`[socket] connected: ${socket.id}`);

    // 6.1 — вход в комнату: sanitize → атомарный лимит → ack → broadcast.
    socket.on('join-room', ({ roomId, displayName }, ack) => {
      const name = sanitizeName(displayName);
      if (!name) {
        ack({ ok: false, reason: 'INVALID_NAME' });
        return;
      }

      const result = rooms.join(roomId, socket.id, name);
      if (!result.ok) {
        ack({ ok: false, reason: result.reason });
        return;
      }

      const room = result.room;
      const self = room.get(socket.id);
      if (!self) {
        ack({ ok: false, reason: 'ROOM_FULL' });
        return;
      }

      socket.data.roomId = roomId;
      socket.data.displayName = name;
      void socket.join(roomId);

      // ack новичку: его id + текущий состав + история (включая системные сообщения).
      ack({
        ok: true,
        selfId: socket.id,
        participants: room.list().map(toParticipantInfo),
        messages: room.messages,
      });

      // Остальным: новый участник + системное сообщение о входе (сохраняем в историю).
      const sys = makeSystemMessage(`${name} присоединился к комнате`);
      room.pushMessage(sys);
      socket.to(roomId).emit('user-joined', toParticipantInfo(self));
      socket.to(roomId).emit('system-message', { id: sys.id, text: sys.text, ts: sys.ts });
    });

    // 6.2 — relay сигналинга 1:1: адресуем получателю `to`, подставляя отправителя `from`.
    socket.on('signal-offer', ({ to, sdp }) => {
      io.to(to).emit('signal-offer', { from: socket.id, sdp });
    });
    socket.on('signal-answer', ({ to, sdp }) => {
      io.to(to).emit('signal-answer', { from: socket.id, sdp });
    });
    socket.on('signal-ice', ({ to, candidate }) => {
      io.to(to).emit('signal-ice', { from: socket.id, candidate });
    });

    socket.on('disconnect', () => {
      // Полный выход (broadcast user-left + system) — в 6.5.
      throttles.delete(socket.id);
      console.log(`[socket] disconnected: ${socket.id}`);
    });
  });
}
