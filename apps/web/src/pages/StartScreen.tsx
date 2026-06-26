import { MAX_PARTICIPANTS } from '@video-chat-room/shared';

import { NameForm } from '../components/NameForm';

/** Стартовый экран: ввод имени и создание комнаты (переход — в 9.2). */
export function StartScreen() {
  return (
    <main className="screen">
      <NameForm
        title="Видеочат-комната"
        hint={`Групповой видеозвонок до ${MAX_PARTICIPANTS} участников с чатом.`}
        submitLabel="Создать комнату"
        onSubmit={() => {
          /* генерация roomId и переход — задача 9.2 */
        }}
      />
    </main>
  );
}
