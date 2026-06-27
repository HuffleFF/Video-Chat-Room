import { Link, useNavigate } from 'react-router-dom';

import { MAX_PARTICIPANTS } from '@video-chat-room/shared';

import { VideoGrid, type GridTile } from '../components/VideoGrid';
import { useRoom } from '../hooks/useRoom';

/** Экран активного звонка: оркестрация через useRoom + видеосетка и контролы. */
export function RoomCall({ roomId, displayName }: { roomId: string; displayName: string }) {
  const navigate = useNavigate();
  const { connectionState, joinError, selfId, localMedia, peers } = useRoom(roomId, displayName);

  if (joinError === 'ROOM_FULL') {
    return (
      <main className="screen">
        <h1>Комната заполнена</h1>
        <p>В комнате уже {MAX_PARTICIPANTS} участника. Попробуйте позже.</p>
        <Link to="/">На главную</Link>
      </main>
    );
  }
  if (joinError === 'timeout' || connectionState === 'unavailable') {
    return (
      <main className="screen">
        <h1>Сервер недоступен</h1>
        <p>Не удалось подключиться к серверу. Попробуйте позже.</p>
        <Link to="/">На главную</Link>
      </main>
    );
  }
  if (joinError) {
    return (
      <main className="screen">
        <h1>Не удалось войти в комнату</h1>
        <Link to="/">На главную</Link>
      </main>
    );
  }
  if (!selfId) {
    return (
      <main className="screen">
        <p>Подключение к комнате…</p>
      </main>
    );
  }

  const copyLink = (): void => {
    void navigator.clipboard?.writeText(window.location.href);
  };

  const tiles: GridTile[] = [
    {
      id: selfId,
      name: `${displayName} (вы)`,
      stream: localMedia.stream,
      micEnabled: localMedia.micEnabled,
      cameraEnabled: localMedia.cameraEnabled,
      isSelf: true,
    },
    ...peers.map((p) => ({
      id: p.id,
      name: p.name,
      stream: p.stream,
      micEnabled: p.micEnabled,
      cameraEnabled: p.cameraEnabled,
    })),
  ];

  return (
    <div className="room">
      <header className="room__header">
        Комната — {peers.length + 1}/{MAX_PARTICIPANTS}
      </header>

      <VideoGrid tiles={tiles} />

      <div className="room__controls">
        <button onClick={localMedia.toggleMic}>
          {localMedia.micEnabled ? 'Выключить микрофон' : 'Включить микрофон'}
        </button>
        <button onClick={() => void localMedia.toggleCamera()}>
          {localMedia.cameraEnabled ? 'Выключить камеру' : 'Включить камеру'}
        </button>
        <button onClick={copyLink}>Копировать ссылку</button>
        <button className="room__leave" onClick={() => navigate('/')}>
          Выйти
        </button>
      </div>
    </div>
  );
}
