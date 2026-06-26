import { MAX_PARTICIPANTS } from '@video-chat-room/shared';

/** Стартовый экран: ввод имени и создание/вход в комнату (наполняется в задаче 9). */
export function StartScreen() {
  return (
    <main className="screen">
      <h1>Видеочат-комната</h1>
      <p>Групповой видеозвонок до {MAX_PARTICIPANTS} участников с чатом.</p>
      <p>Стартовый экран — заглушка (ввод имени и «Создать комнату» — задача 9).</p>
    </main>
  );
}
