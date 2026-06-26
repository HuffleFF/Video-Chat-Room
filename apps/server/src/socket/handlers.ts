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
import { sanitizeName, validateMessage } from '../lib/validation.js';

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

    // 6.3 — чат: throttle → валидация → история → broadcast всем в комнате.
    socket.on('chat-message', ({ text }) => {
      const roomId = socket.data.roomId;
      const authorName = socket.data.displayName;
      if (!roomId || !authorName) return; // не в комнате — игнорируем

      // Анти-флуд: молча отбрасываем сверхлимитные сообщения.
      if (throttles.get(socket.id)?.tryConsume() === false) return;

      const valid = validateMessage(text);
      if (!valid.ok) {
        socket.emit('server-error', { code: 'INVALID_MESSAGE', message: 'Некорректное сообщение' });
        return;
      }

      const room = rooms.getRoom(roomId);
      if (!room) return;

      const msg: ChatMessage = {
        id: randomUUID(),
        kind: 'user',
        authorName,
        text: valid.text,
        ts: Date.now(),
      };
      room.pushMessage(msg);
      io.to(roomId).emit('chat-message', {
        id: msg.id,
        authorName,
        text: msg.text,
        ts: msg.ts,
      });
    });

    // 6.4 — медиа-статус: обновляем флаги участника и шлём остальным.
    socket.on('media-state', ({ micEnabled, cameraEnabled }) => {
      const roomId = socket.data.roomId;
      if (!roomId) return;
      const participant = rooms.getRoom(roomId)?.get(socket.id);
      if (!participant) return;

      participant.micEnabled = micEnabled;
      participant.cameraEnabled = cameraEnabled;
      socket.to(roomId).emit('media-state', { id: socket.id, micEnabled, cameraEnabled });
    });

    // 6.5 — выход из комнаты (общий для leave-room и disconnect).
    function leaveCurrentRoom(): void {
      const roomId = socket.data.roomId;
      if (!roomId) return;
      const name = socket.data.displayName ?? 'Участник';

      // Удаляем участника; комната удаляется из памяти, если опустела.
      rooms.leave(roomId, socket.id);
      void socket.leave(roomId);
      socket.data.roomId = undefined;

      // Остальным: участник вышел.
      socket.to(roomId).emit('user-left', { id: socket.id });

      // Системное сообщение — только если комната ещё жива (есть кому показать/хранить).
      const room = rooms.getRoom(roomId);
      if (room) {
        const sys = makeSystemMessage(`${name} покинул комнату`);
        room.pushMessage(sys);
        socket.to(roomId).emit('system-message', { id: sys.id, text: sys.text, ts: sys.ts });
      }
    }

    socket.on('leave-room', leaveCurrentRoom);

    socket.on('disconnect', () => {
      leaveCurrentRoom();
      throttles.delete(socket.id);
      console.log(`[socket] disconnected: ${socket.id}`);
    });
  });
}
