import { useCallback, useEffect, useState } from 'react';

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

/**
 * Чат комнаты (TDD §4, US-8/US-9, F-12..F-15). Подписывается на chat-message и
 * system-message, копит историю. Отправленное возвращается broadcast'ом — оптимистично
 * не добавляем, чтобы не дублировать.
 */
export function useChat(socket: AppSocket): UseChat {
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    const onChat = (m: ChatMessagePayloadS2C): void =>
      setMessages((prev) => [
        ...prev,
        { id: m.id, kind: 'user', authorName: m.authorName, text: m.text, ts: m.ts },
      ]);
    const onSystem = (m: SystemMessagePayloadS2C): void =>
      setMessages((prev) => [...prev, { id: m.id, kind: 'system', text: m.text, ts: m.ts }]);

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

  const reset = useCallback((initial: ChatMessage[]) => setMessages(initial), []);

  return { messages, send, reset };
}
