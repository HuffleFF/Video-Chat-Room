import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';

import { NameForm } from '../components/NameForm';

interface RoomLocationState {
  displayName?: string;
}

/** Экран комнаты: видеосетка, чат, контролы (наполняется в задачах 13–17). */
export function RoomScreen() {
  const { roomId } = useParams();
  const location = useLocation();

  // Имя могло прийти со стартового экрана (navigation-state). При входе по ссылке его нет.
  const initialName = (location.state as RoomLocationState | null)?.displayName;
  const [displayName, setDisplayName] = useState<string | undefined>(initialName);

  // Вход по ссылке без имени → тот же экран ввода имени перед подключением (US-4).
  if (!displayName) {
    return (
      <main className="screen">
        <NameForm
          title="Вход в комнату"
          hint="Представьтесь, чтобы присоединиться к звонку."
          submitLabel="Войти"
          onSubmit={setDisplayName}
        />
      </main>
    );
  }

  return (
    <main className="screen">
      <h1>Комната {roomId}</h1>
      <p>
        Вы вошли как <strong>{displayName}</strong>. Подключение, медиа и чат — задачи 10–17.
      </p>
    </main>
  );
}
