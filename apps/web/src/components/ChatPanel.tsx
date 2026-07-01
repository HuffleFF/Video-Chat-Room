import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

import { MAX_MESSAGE_LEN, type ChatMessage } from '@video-chat-room/shared';

import { computeAuthorTags } from '../lib/chat-authors';
import { formatTime } from '../lib/time-format';

import styles from './ChatPanel.module.scss';

export interface ChatPanelProps {
  messages: ChatMessage[];
  onSend: (text: string) => void;
}

/** Панель чата: история (с автоскроллом) и форма отправки. Рендер сообщений — 16.3. */
export function ChatPanel({ messages, onSend }: ChatPanelProps) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const authorTags = useMemo(() => computeAuthorTags(messages), [messages]);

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
    <div className={styles.chat}>
      <div className={styles.messages} ref={listRef}>
        {messages.map((m) =>
          m.kind === 'system' ? (
            // Системное сообщение (вход/выход) — только текст, без авторства.
            <div key={m.id} className={`${styles.msg} ${styles.msgSystem}`}>
              <span className={styles.time}>{formatTime(m.ts)}</span> {m.text}
            </div>
          ) : (
            // Пользовательское сообщение. Текст рендерится как текст (React экранирует),
            // без dangerouslySetInnerHTML (TDD §10, F-39).
            <div key={m.id} className={styles.msg}>
              <span className={styles.time}>{formatTime(m.ts)}</span>{' '}
              <span className={styles.author}>
                {m.authorName}
                {m.authorId && authorTags.has(m.authorId) && (
                  <span className={styles.authorTag}>#{authorTags.get(m.authorId)}</span>
                )}
              </span>
              : {m.text}
            </div>
          ),
        )}
      </div>
      <form className={styles.form} onSubmit={handleSubmit}>
        <input
          className={styles.input}
          value={text}
          maxLength={MAX_MESSAGE_LEN}
          placeholder="Сообщение…"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button className={styles.send} type="submit" disabled={!text.trim()}>
          Отправить
        </button>
      </form>
    </div>
  );
}
