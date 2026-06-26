import { useState, type FormEvent } from 'react';

import { MAX_NAME_LEN } from '@video-chat-room/shared';

import { validateDisplayName } from '../lib/validateName';

interface NameFormProps {
  /** Текст кнопки отправки (например, «Создать комнату» или «Войти»). */
  submitLabel: string;
  /** Вызывается с валидным (обрезанным) именем при отправке. */
  onSubmit: (name: string) => void;
  title?: string;
  hint?: string;
}

/**
 * Переиспользуемая форма ввода имени с клиентской валидацией и подсказками.
 * Используется на стартовом экране и при входе по ссылке (один и тот же UI).
 */
export function NameForm({ submitLabel, onSubmit, title, hint }: NameFormProps) {
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);

  const validation = validateDisplayName(name);
  const showError = touched && !validation.ok;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!validation.ok) return;
    onSubmit(name.trim());
  };

  return (
    <form className="name-form" onSubmit={handleSubmit} noValidate>
      {title && <h1>{title}</h1>}
      {hint && <p className="name-form__hint">{hint}</p>}

      <input
        className="name-form__input"
        type="text"
        value={name}
        maxLength={MAX_NAME_LEN}
        placeholder="Ваше имя"
        autoFocus
        autoComplete="off"
        aria-invalid={showError}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => setTouched(true)}
      />

      <div className="name-form__meta">
        <span className="name-form__error">{showError ? validation.reason : ''}</span>
        <span className="name-form__count">
          {name.trim().length}/{MAX_NAME_LEN}
        </span>
      </div>

      <button className="name-form__submit" type="submit" disabled={!validation.ok}>
        {submitLabel}
      </button>
    </form>
  );
}
