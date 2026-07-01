import { useCallback, useEffect, useReducer } from 'react';

import type {
  ChatMessage,
  ChatMessagePayloadS2C,
  SystemMessagePayloadS2C,
} from '@video-chat-room/shared';

import type { AppSocket } from '../signaling/socketClient';

export interface UseChat {
  messages: ChatMessage[];
  /** Отправить сообщение (пустые/пробельные не отправляются). */
  send: (text: string) => void;
  /** Задать начальную историю из ack join-room (поздний вход тоже видит её). */
  reset: (messages: ChatMessage[]) => void;
}

type ChatAction =
  | { type: 'reset'; messages: ChatMessage[] }
  | { type: 'user'; payload: ChatMessagePayloadS2C }
  | { type: 'system'; payload: SystemMessagePayloadS2C };

export function chatReducer(state: ChatMessage[], action: ChatAction): ChatMessage[] {
  switch (action.type) {
    case 'reset':
      return action.messages;
    case 'user':
      return [
        ...state,
        {
          id: action.payload.id,
          kind: 'user',
          authorId: action.payload.authorId,
          authorName: action.payload.authorName,
          text: action.payload.text,
          ts: action.payload.ts,
        },
      ];
    case 'system':
      return [
        ...state,
        { id: action.payload.id, kind: 'system', text: action.payload.text, ts: action.payload.ts },
      ];
    default:
      return state;
  }
}

/**
 * Чат комнаты (TDD §4, US-8/US-9, F-12..F-15). Подписывается на chat-message и
 * system-message, копит историю. Отправленное возвращается broadcast'ом — оптимистично
 * не добавляем, чтобы не дублировать.
 */
export function useChat(socket: AppSocket): UseChat {
  const [messages, dispatch] = useReducer(chatReducer, []);

  useEffect(() => {
    const onChat = (m: ChatMessagePayloadS2C): void => dispatch({ type: 'user', payload: m });
    const onSystem = (m: SystemMessagePayloadS2C): void => dispatch({ type: 'system', payload: m });

    socket.on('chat-message', onChat);
    socket.on('system-message', onSystem);
    return () => {
      socket.off('chat-message', onChat);
      socket.off('system-message', onSystem);
    };
  }, [socket]);

  const send = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      socket.emit('chat-message', { text: trimmed });
    },
    [socket],
  );

  const reset = useCallback(
    (initial: ChatMessage[]) => dispatch({ type: 'reset', messages: initial }),
    [],
  );

  return { messages, send, reset };
}
