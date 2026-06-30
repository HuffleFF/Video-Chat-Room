import { useNavigate } from 'react-router-dom';

import { MAX_PARTICIPANTS } from '@video-chat-room/shared';

import { NameForm } from '../components/NameForm';
import styles from '../styles/Screen.module.scss';

/** Стартовый экран: ввод имени и создание комнаты. */
export function StartScreen() {
  const navigate = useNavigate();

  const handleCreate = (displayName: string) => {
    // roomId генерируется на клиенте (TDD §5); сервер id не придумывает, а принимает из join-room.
    const roomId = crypto.randomUUID();
    // Имя несём через эфемерный navigation-state (без localStorage — ограничение проекта).
    navigate(`/room/${roomId}`, { state: { displayName } });
  };

  return (
    <main className={styles.screen}>
      <NameForm
        title="Видеочат-комната"
        hint={`Групповой видеозвонок до ${MAX_PARTICIPANTS} участников с чатом.`}
        submitLabel="Создать комнату"
        onSubmit={handleCreate}
      />
    </main>
  );
}
