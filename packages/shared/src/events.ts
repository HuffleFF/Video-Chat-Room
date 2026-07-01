/**
 * Контракты Socket.io: имена событий, payload-карты (C→S и S→C), коды ошибок.
 * Единый источник истины, чтобы клиент и сервер не расходились (TDD §6).
 *
 * Важно: этот пакет собирается и для сервера (lib ES2022, без DOM), поэтому здесь
 * НЕЛЬЗЯ ссылаться на DOM-типы (RTCSessionDescriptionInit / RTCIceCandidateInit).
 * Для SDP/ICE заданы свои JSON-сериализуемые типы — структурно совместимые с WebRTC на клиенте.
 */

import type { ChatMessage, MediaFlags, ParticipantInfo, QualityTier } from './types.js';

// ───────────────────────── Коды ошибок ─────────────────────────

/** Причины отказа при входе в комнату (ack `join-room`). */
export const JoinErrorReason = {
  ROOM_FULL: 'ROOM_FULL',
  INVALID_NAME: 'INVALID_NAME',
} as const;
export type JoinErrorReason = (typeof JoinErrorReason)[keyof typeof JoinErrorReason];

/** Коды для события `server-error { code, message }`. */
export const ServerErrorCode = {
  ROOM_FULL: 'ROOM_FULL',
  INVALID_NAME: 'INVALID_NAME',
  INVALID_MESSAGE: 'INVALID_MESSAGE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL',
} as const;
export type ServerErrorCode = (typeof ServerErrorCode)[keyof typeof ServerErrorCode];

// ───────────────────────── Имена событий ─────────────────────────

/** Имена событий клиент → сервер. */
export const CLIENT_EVENTS = {
  JOIN_ROOM: 'join-room',
  LEAVE_ROOM: 'leave-room',
  SIGNAL_OFFER: 'signal-offer',
  SIGNAL_ANSWER: 'signal-answer',
  SIGNAL_ICE: 'signal-ice',
  CHAT_MESSAGE: 'chat-message',
  MEDIA_STATE: 'media-state',
  REQUEST_QUALITY: 'request-quality',
} as const;

/** Имена событий сервер → клиент. */
export const SERVER_EVENTS = {
  USER_JOINED: 'user-joined',
  USER_LEFT: 'user-left',
  SIGNAL_OFFER: 'signal-offer',
  SIGNAL_ANSWER: 'signal-answer',
  SIGNAL_ICE: 'signal-ice',
  CHAT_MESSAGE: 'chat-message',
  SYSTEM_MESSAGE: 'system-message',
  MEDIA_STATE: 'media-state',
  REQUEST_QUALITY: 'request-quality',
  SERVER_ERROR: 'server-error',
} as const;

// ───────────────────────── WebRTC-примитивы (без DOM) ─────────────────────────

/** Сериализуемое SDP-описание. Совместимо с RTCSessionDescriptionInit на клиенте. */
export interface SessionDescription {
  type: 'offer' | 'answer' | 'pranswer' | 'rollback';
  sdp?: string;
}

/** Сериализуемый ICE-кандидат. Совместим с RTCIceCandidateInit на клиенте. */
export interface IceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

// ───────────────────────── Payload'ы: клиент → сервер ─────────────────────────

export interface JoinRoomPayload {
  roomId: string;
  displayName: string;
}

/** Успех/отказ входа — возвращается через ack-колбэк `join-room`. */
export type JoinAck =
  | { ok: true; selfId: string; participants: ParticipantInfo[]; messages: ChatMessage[] }
  | { ok: false; reason: JoinErrorReason };

export interface SignalOfferPayloadC2S {
  to: string;
  sdp: SessionDescription;
}
export interface SignalAnswerPayloadC2S {
  to: string;
  sdp: SessionDescription;
}
export interface SignalIcePayloadC2S {
  to: string;
  candidate: IceCandidate;
}
export interface ChatMessagePayloadC2S {
  text: string;
}
/** `media-state` от клиента — это просто флаги (id подставляет сервер). */
export type MediaStatePayloadC2S = MediaFlags;
/** Запрос качества к конкретному пиру: «шли мне видео в тире `tier`». */
export interface RequestQualityPayloadC2S {
  to: string;
  tier: QualityTier;
}

// ───────────────────────── Payload'ы: сервер → клиент ─────────────────────────

/** Новый участник вошёл. */
export type UserJoinedPayloadS2C = ParticipantInfo;

export interface UserLeftPayloadS2C {
  id: string;
}

export interface SignalOfferPayloadS2C {
  from: string;
  sdp: SessionDescription;
}
export interface SignalAnswerPayloadS2C {
  from: string;
  sdp: SessionDescription;
}
export interface SignalIcePayloadS2C {
  from: string;
  candidate: IceCandidate;
}

/** Пользовательское сообщение чата (broadcast всем в комнате). */
export interface ChatMessagePayloadS2C {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  ts: number;
}

/** Системное сообщение (вход/выход): только текст, без авторства. */
export interface SystemMessagePayloadS2C {
  id: string;
  text: string;
  ts: number;
}

/** Изменение медиа-флагов участника. */
export interface MediaStatePayloadS2C extends MediaFlags {
  id: string;
}

/** Запрос качества от получателя `from`: применить к своему sender на него. */
export interface RequestQualityPayloadS2C {
  from: string;
  tier: QualityTier;
}

export interface ServerErrorPayloadS2C {
  code: ServerErrorCode;
  message: string;
}

// ───────────────────────── Типизированные карты для socket.io ─────────────────────────

/** Сигнатуры событий клиент → сервер (для типизации socket.io на клиенте и сервере). */
export interface ClientToServerEvents {
  'join-room': (payload: JoinRoomPayload, ack: (res: JoinAck) => void) => void;
  'leave-room': () => void;
  'signal-offer': (payload: SignalOfferPayloadC2S) => void;
  'signal-answer': (payload: SignalAnswerPayloadC2S) => void;
  'signal-ice': (payload: SignalIcePayloadC2S) => void;
  'chat-message': (payload: ChatMessagePayloadC2S) => void;
  'media-state': (payload: MediaStatePayloadC2S) => void;
  'request-quality': (payload: RequestQualityPayloadC2S) => void;
}

/** Сигнатуры событий сервер → клиент. */
export interface ServerToClientEvents {
  'user-joined': (payload: UserJoinedPayloadS2C) => void;
  'user-left': (payload: UserLeftPayloadS2C) => void;
  'signal-offer': (payload: SignalOfferPayloadS2C) => void;
  'signal-answer': (payload: SignalAnswerPayloadS2C) => void;
  'signal-ice': (payload: SignalIcePayloadS2C) => void;
  'chat-message': (payload: ChatMessagePayloadS2C) => void;
  'system-message': (payload: SystemMessagePayloadS2C) => void;
  'media-state': (payload: MediaStatePayloadS2C) => void;
  'request-quality': (payload: RequestQualityPayloadS2C) => void;
  'server-error': (payload: ServerErrorPayloadS2C) => void;
}

/** События сервер↔сервер (не используются — один процесс). */
export type InterServerEvents = Record<string, never>;

/** Данные, привязанные к сокету на сервере (заполняются при join). */
export interface SocketData {
  roomId?: string;
  displayName?: string;
}
