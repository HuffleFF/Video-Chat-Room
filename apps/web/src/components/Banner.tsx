import type { ReactNode } from 'react';

import styles from './Banner.module.scss';

export interface BannerProps {
  children: ReactNode;
  tone?: 'warning' | 'error';
  onClose?: () => void;
}

/** Информационный баннер (не блокирующий): предупреждения и ошибки внутри комнаты. */
export function Banner({ children, tone = 'warning', onClose }: BannerProps) {
  return (
    <div className={`${styles.banner} ${styles[tone]}`} role="alert">
      <span>{children}</span>
      {onClose && (
        <button className={styles.close} onClick={onClose} aria-label="Закрыть">
          ×
        </button>
      )}
    </div>
  );
}
