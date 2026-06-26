import { io, type Socket } from 'socket.io-client';

import type { ClientToServerEvents, ServerToClientEvents } from '@video-chat-room/shared';

/**
 * Типизированная обёртка над socket.io-client (TDD §4, §6).
 * Сокет параметризован контрактами из packages/shared: emit/on проверяются по events.ts.
 * Порядок дженериков на клиенте: <события которые слушаем, события которые шлём>.
 */
export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface SocketClientOptions {
  /** URL сервера. По умолчанию — тот же origin (в dev Vite проксирует /socket.io на сервер). */
  url?: string;
}

export class SocketClient {
  /** Типизированный сокет: используйте `.emit`/`.on` напрямую — они проверяются типами. */
  readonly socket: AppSocket;

  constructor(options: SocketClientOptions = {}) {
    // autoConnect:false — соединением управляет потребитель явным connect().
    this.socket = options.url
      ? io(options.url, { autoConnect: false })
      : io({ autoConnect: false });
  }

  connect(): void {
    if (!this.socket.connected) this.socket.connect();
  }

  disconnect(): void {
    this.socket.disconnect();
  }
}
