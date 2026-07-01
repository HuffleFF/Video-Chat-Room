import { useEffect, useRef, useState } from 'react';

import styles from './VideoTile.module.scss';

export interface VideoTileProps {
  name: string;
  stream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  /** Своя плитка: видео без звука (эхо) и зеркальное. */
  isSelf?: boolean;
  /** Заглушить вывод звука этой плитки (режим «выключить звук»). */
  outputMuted?: boolean;
  /** Клик по плитке (используется для спотлайта). Если задан — плитка кликабельна. */
  onClick?: () => void;
}

/** Силуэт-заглушка, когда камера выключена или потока нет. */
function SilhouetteIcon() {
  return (
    <svg className={styles.silhouette} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.4 0-8 2.7-8 6v2h16v-2c0-3.3-3.6-6-8-6Z"
      />
    </svg>
  );
}

/** Иконка перечёркнутого микрофона. */
function MicOffIcon() {
  return (
    <svg className={styles.micOff} viewBox="0 0 24 24" aria-label="микрофон выключен">
      <path
        fill="currentColor"
        d="M15 10.6V5a3 3 0 0 0-5.9-.7l5.9 6.3ZM19 11h-1.7a5.3 5.3 0 0 1-.4 1.9l1.2 1.2c.5-.9.9-2 .9-3.1ZM3.3 3 2 4.3l6 6V11a4 4 0 0 0 6 3.7l1.1 1.1A6 6 0 0 1 6 11H4.3A7.8 7.8 0 0 0 11 18.9V22h2v-3.1c.9-.1 1.7-.4 2.5-.8l4.2 4.2 1.3-1.3L3.3 3Z"
      />
    </svg>
  );
}

/** Плитка участника: видео или силуэт, имя-оверлей и индикатор выключенного микрофона. */
export function VideoTile({
  name,
  stream,
  micEnabled,
  cameraEnabled,
  isSelf = false,
  outputMuted = false,
  onClick,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [needsGesture, setNeedsGesture] = useState(false);
  const showVideo = cameraEnabled && stream !== null;
  const clickable = typeof onClick === 'function';

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (!stream) return;

    // Autoplay: после жеста входа обычно разрешён; если браузер блокирует
    // воспроизведение удалённого медиа со звуком — предлагаем кнопку (14.3).
    void el.play().then(
      () => setNeedsGesture(false),
      () => {
        if (!isSelf) setNeedsGesture(true);
      },
    );
  }, [stream, isSelf]);

  const handleEnableSound = (): void => {
    void videoRef.current?.play().then(
      () => setNeedsGesture(false),
      () => {
        /* остаёмся с кнопкой */
      },
    );
  };

  return (
    <div
      className={clickable ? `${styles.tile} ${styles.clickable}` : styles.tile}
      data-testid="tile"
      onClick={onClick}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isSelf || outputMuted}
        className={isSelf ? `${styles.video} ${styles.videoSelf}` : styles.video}
        style={{ display: showVideo ? 'block' : 'none' }}
      />
      {!showVideo && (
        <div className={styles.placeholder}>
          <SilhouetteIcon />
        </div>
      )}
      {needsGesture && (
        <button
          className={styles.sound}
          onClick={(e) => {
            e.stopPropagation();
            handleEnableSound();
          }}
        >
          Включить звук
        </button>
      )}
      <div className={styles.label}>
        {!micEnabled && <MicOffIcon />}
        <span>{name}</span>
      </div>
    </div>
  );
}
