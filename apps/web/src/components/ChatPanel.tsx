import { useEffect, useRef, useState, type FormEvent } from 'react';

import { MAX_MESSAGE_LEN, type ChatMessage } from '@video-chat-room/shared';

import { formatTime } from '../lib/time-format';

export interface ChatPanelProps {
  messages: ChatMessage[];
  onSend: (text: string) => void;
}

/** Панель чата: история (с автоскроллом) и форма отправки. Рендер сообщений — 16.3. */
export function ChatPanel({ messages, onSend }: ChatPanelProps) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  // Автоскролл к новому сообщению (US-8).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return; // запрет пустых/пробельных (F-39)
    onSend(trimmed);
    setText('');
  };

  return (
    <aside className="chat">
      <div className="chat__messages" ref={listRef}>
        {messages.map((m) =>
          m.kind === 'system' ? (
            // Системное сообщение (вход/выход) — только текст, без авторства.
            <div key={m.id} className="chat__msg chat__msg--system">
              <span className="chat__time">{formatTime(m.ts)}</span> {m.text}
            </div>
          ) : (
            // Пользовательское сообщение. Текст рендерится как текст (React экранирует),
            // без dangerouslySetInnerHTML (TDD §10, F-39).
            <div key={m.id} className="chat__msg">
              <span className="chat__time">{formatTime(m.ts)}</span>{' '}
              <span className="chat__author">{m.authorName}</span>: {m.text}
            </div>
          ),
        )}
      </div>
      <form className="chat__form" onSubmit={handleSubmit}>
        <input
          className="chat__input"
          value={text}
          maxLength={MAX_MESSAGE_LEN}
          placeholder="Сообщение…"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="chat__send" type="submit" disabled={!text.trim()}>
          Отправить
        </button>
      </form>
    </aside>
  );
}
