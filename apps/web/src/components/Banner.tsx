import type { ReactNode } from 'react';

export interface BannerProps {
  children: ReactNode;
  tone?: 'warning' | 'error';
  onClose?: () => void;
}

/** Информационный баннер (не блокирующий): предупреждения и ошибки внутри комнаты. */
export function Banner({ children, tone = 'warning', onClose }: BannerProps) {
  return (
    <div className={`banner banner--${tone}`} role="alert">
      <span className="banner__text">{children}</span>
      {onClose && (
        <button className="banner__close" onClick={onClose} aria-label="Закрыть">
          ×
        </button>
      )}
    </div>
  );
}
