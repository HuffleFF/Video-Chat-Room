/**
 * Доменные типы и DTO, общие для клиента и сервера.
 * Имена Socket.io-событий и payload-карты — в `events.ts` (используют типы отсюда).
 * См. TDD §5 (модель данных) и §6 (контракты).
 */

/** Флаги состояния медиа участника (микрофон/камера). */
export interface MediaFlags {
  micEnabled: boolean;
  cameraEnabled: boolean;
}

/**
 * Участник комнаты — серверное доменное представление (живёт в памяти RoomManager).
 * `socketId` — внутренний идентификатор, в UI напрямую не показывается (TDD §5, PRD F-17/F-30).
 */
export interface Participant extends MediaFlags {
  /** Внутренний ID от Socket.io. Уникален; в UI не отображается. */
  socketId: string;
  /** Отображаемое имя: sanitized, 1..MAX_NAME_LEN, без спецсимволов. */
  displayName: string;
  /** Время входа, epoch ms (серверное). */
  joinedAt: number;
}

/**
 * Публичное представление участника «на проводе» (в payload'ах сервер→клиент).
 * `id` — это тот же `socketId`, но переименован для клиента; одинаковые `name` в комнате допускаются.
 */
export interface ParticipantInfo extends MediaFlags {
  id: string;
  name: string;
}

/**
 * Запрошенное получателем качество исходящего видео отправителя (mesh).
 * Получатель просит разрешение под размер плитки, под которой показывает пира;
 * отправитель применяет к своему sender на этого получателя (см. design §13).
 */
export type QualityTier = 'low' | 'mid' | 'high';

/** Вид сообщения чата: пользовательское или системное (вход/выход). */
export type ChatMessageKind = 'user' | 'system';

/**
 * Сообщение чата — хранится в `Room.messages` (история текущей жизни комнаты, PRD F-14).
 * `ts` — серверное время (epoch ms); клиент рендерит HH:MM в локали.
 */
export interface ChatMessage {
  id: string;
  kind: ChatMessageKind;
  /** Только для `kind === 'user'`. */
  authorName?: string;
  /** Только для `kind === 'user'`: socketId автора — различает одинаковые ники. */
  authorId?: string;
  /** Текст: sanitized, непустой после trim, ≤ MAX_MESSAGE_LEN. */
  text: string;
  ts: number;
}

/**
 * Комната — серверное доменное представление (концептуально, TDD §5).
 * Хранится только в памяти; БД/персистентности нет. `id` приходит от клиента в `join-room`.
 */
export interface Room {
  id: string;
  /** Ключ — `socketId`. */
  participants: Map<string, Participant>;
  /** История сообщений текущей жизни комнаты. */
  messages: ChatMessage[];
  createdAt: number;
}

/** Реестр комнат в RoomManager. Ключ — `roomId`. */
export type Rooms = Map<string, Room>;
