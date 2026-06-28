import { io, type Socket } from 'socket.io-client';

import type {
  ClientToServerEvents,
  JoinAck,
  JoinRoomPayload,
  ServerToClientEvents,
} from '@video-chat-room/shared';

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

/**
 * Состояние соединения для UI:
 * - `idle` — ещё не подключались;
 * - `connecting` — идёт подключение;
 * - `connected` — соединение установлено;
 * - `disconnected` — соединение разорвано после успешного подключения;
 * - `unavailable` — сервер недоступен (connect_error/таймаут, US-13).
 */
export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'unavailable';

type ConnectionListener = (state: ConnectionState) => void;

export class SocketClient {
  /** Типизированный сокет: используйте `.emit`/`.on` напрямую — они проверяются типами. */
  readonly socket: AppSocket;

  /** Таймаут ожидания ack на join-room, мс. */
  private static readonly JOIN_TIMEOUT_MS = 8000;

  private state: ConnectionState = 'idle';
  private readonly listeners = new Set<ConnectionListener>();

  constructor(options: SocketClientOptions = {}) {
    // autoConnect:false — соединением управляет потребитель явным connect().
    // reconnection:false — авто-переподключение не выполняется (PRD US-11/F-18):
    // обрыв окончателен, возврат в звонок — только повторным входом.
    const opts = { autoConnect: false, reconnection: false } as const;
    this.socket = options.url ? io(options.url, opts) : io(opts);

    this.socket.on('connect', () => this.setState('connected'));
    this.socket.on('disconnect', () => this.setState('disconnected'));
    // connect_error — сервер недоступен или соединение не удалось (в т.ч. таймаут).
    this.socket.on('connect_error', () => this.setState('unavailable'));
  }

  connect(): void {
    if (this.socket.connected) return;
    this.setState('connecting');
    this.socket.connect();
  }

  disconnect(): void {
    this.socket.disconnect();
  }

  /**
   * Войти в комнату и дождаться ack сервера (TDD §6).
   * Промис резолвится с `JoinAck` ({ ok:true, ... } | { ok:false, reason }).
   * Реджектится, если сервер не ответил за отведённое время (сервер недоступен).
   */
  joinRoom(payload: JoinRoomPayload): Promise<JoinAck> {
    return new Promise<JoinAck>((resolve, reject) => {
      this.socket
        .timeout(SocketClient.JOIN_TIMEOUT_MS)
        .emit('join-room', payload, (err: Error | null, ack: JoinAck) => {
          if (err) {
            reject(new Error('Сервер не ответил на запрос входа в комнату (таймаут)'));
            return;
          }
          resolve(ack);
        });
    });
  }

  getState(): ConnectionState {
    return this.state;
  }

  /** Подписка на изменения состояния. Сразу вызывает колбэк с текущим состоянием. Возвращает отписку. */
  onConnectionState(listener: ConnectionListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private setState(next: ConnectionState): void {
    if (next === this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener(next);
  }
}
