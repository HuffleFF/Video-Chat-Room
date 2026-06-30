import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';

import { NameForm } from '../components/NameForm';
import styles from '../styles/Screen.module.scss';

import { RoomCall } from './RoomCall';

interface RoomLocationState {
  displayName?: string;
}

/** Экран комнаты: ворота ввода имени (US-4), затем активный звонок (RoomCall). */
export function RoomScreen() {
  const { roomId } = useParams();
  const location = useLocation();

  // Имя могло прийти со стартового экрана (navigation-state). При входе по ссылке его нет.
  const initialName = (location.state as RoomLocationState | null)?.displayName;
  const [displayName, setDisplayName] = useState<string | undefined>(initialName);

  if (!roomId) {
    return (
      <main className={styles.screen}>
        <p>Некорректная ссылка на комнату.</p>
      </main>
    );
  }

  // Вход по ссылке без имени → тот же экран ввода имени перед подключением (US-4).
  if (!displayName) {
    return (
      <main className={styles.screen}>
        <NameForm
          title="Вход в комнату"
          hint="Представьтесь, чтобы присоединиться к звонку."
          submitLabel="Войти"
          onSubmit={setDisplayName}
        />
      </main>
    );
  }

  return <RoomCall roomId={roomId} displayName={displayName} />;
}
