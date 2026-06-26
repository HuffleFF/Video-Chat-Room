import { useParams } from 'react-router-dom';

/** Экран комнаты: видеосетка, чат, контролы (наполняется в задачах 13–17). */
export function RoomScreen() {
  const { roomId } = useParams();
  return (
    <main className="screen">
      <h1>Комната {roomId}</h1>
      <p>Экран комнаты — заглушка (видео, чат, контролы — задачи 13–17).</p>
    </main>
  );
}
