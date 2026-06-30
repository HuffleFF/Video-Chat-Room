import { useEffect, useState } from 'react';

import styles from './ControlBar.module.scss';

export interface ControlBarProps {
  micEnabled: boolean;
  cameraEnabled: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onLeave: () => void;
}

/** Панель управления звонком: микрофон, камера, копирование ссылки, выход (US-3/US-7/US-10). */
export function ControlBar({
  micEnabled,
  cameraEnabled,
  onToggleMic,
  onToggleCamera,
  onLeave,
}: ControlBarProps) {
  const [copied, setCopied] = useState(false);

  // Подтверждение «скопировано» гаснет само через 2с.
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copyLink = (): void => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(window.location.href).then(
      () => setCopied(true),
      () => {
        /* не удалось скопировать — оставляем кнопку как есть */
      },
    );
  };

  return (
    <div className={styles.controls}>
      <button onClick={onToggleMic}>
        {micEnabled ? 'Выключить микрофон' : 'Включить микрофон'}
      </button>
      <button onClick={onToggleCamera}>
        {cameraEnabled ? 'Выключить камеру' : 'Включить камеру'}
      </button>
      <button onClick={copyLink}>{copied ? 'Ссылка скопирована ✓' : 'Копировать ссылку'}</button>
      <button className={styles.leave} onClick={onLeave}>
        Выйти
      </button>
    </div>
  );
}
