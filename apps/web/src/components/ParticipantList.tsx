import styles from './ParticipantList.module.scss';

export interface ParticipantItem {
  /** Внутренний id (socketId) — ключ различения тёзок; в UI не показывается (F-30). */
  id: string;
  name: string;
  micEnabled: boolean;
  cameraEnabled: boolean;
  isSelf?: boolean;
}

function MicOffIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-label="микрофон выключен">
      <path
        fill="currentColor"
        d="M15 10.6V5a3 3 0 0 0-5.9-.7l5.9 6.3ZM3.3 3 2 4.3l6 6V11a4 4 0 0 0 6 3.7l1.1 1.1A6 6 0 0 1 6 11H4.3A7.8 7.8 0 0 0 11 18.9V22h2v-3.1c.9-.1 1.7-.4 2.5-.8l4.2 4.2 1.3-1.3L3.3 3Z"
      />
    </svg>
  );
}

function CameraOffIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-label="камера выключена">
      <path
        fill="currentColor"
        d="M3.3 3 2 4.3l1.1 1.1A2 2 0 0 0 3 6v12a2 2 0 0 0 2 2h12a2 2 0 0 0 .9-.2l2.8 2.9 1.3-1.4L3.3 3ZM21 6.5l-4 4V8a2 2 0 0 0-2-2H9.8l11.2 11.2V6.5Z"
      />
    </svg>
  );
}

/**
 * Список участников комнаты в реальном времени (US-9, F-16, F-30).
 * Тёзки различаются по внутреннему id (ключ), сам id не отображается.
 */
export function ParticipantList({ participants }: { participants: ParticipantItem[] }) {
  return (
    <div className={styles.participants}>
      <div className={styles.title}>Участники ({participants.length})</div>
      <ul className={styles.list}>
        {participants.map((p) => (
          <li key={p.id} className={styles.item} data-testid="participant">
            <span className={styles.name}>
              {p.name}
              {p.isSelf ? ' (вы)' : ''}
            </span>
            <span className={styles.icons}>
              {!p.micEnabled && <MicOffIcon />}
              {!p.cameraEnabled && <CameraOffIcon />}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
