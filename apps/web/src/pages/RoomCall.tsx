import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { MAX_PARTICIPANTS } from '@video-chat-room/shared';

import { useRoom } from '../hooks/useRoom';

/** Видеоэлемент, привязанный к MediaStream (вынесется в VideoTile — задача 14). */
function MediaVideo({ stream, muted }: { stream: MediaStream | null; muted: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && el.srcObject !== stream) el.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className="tile__video" />;
}

interface TileProps {
  name: string;
  stream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  muted: boolean;
}

function Tile({ name, stream, micEnabled, cameraEnabled, muted }: TileProps) {
  return (
    <div className="tile">
      {cameraEnabled && stream ? (
        <MediaVideo stream={stream} muted={muted} />
      ) : (
        <div className="tile__placeholder">{name.charAt(0).toUpperCase()}</div>
      )}
      <div className="tile__label">
        {!micEnabled && <span aria-label="микрофон выключен">🔇</span>} {name}
      </div>
    </div>
  );
}

/** Экран активного звонка: оркестрация через useRoom + минимальная сетка/контролы. */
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

  return (
    <div className="room">
      <header className="room__header">
        Комната — {peers.length + 1}/{MAX_PARTICIPANTS}
      </header>

      <div className="room__grid">
        <Tile
          name={`${displayName} (вы)`}
          stream={localMedia.stream}
          micEnabled={localMedia.micEnabled}
          cameraEnabled={localMedia.cameraEnabled}
          muted
        />
        {peers.map((p) => (
          <Tile
            key={p.id}
            name={p.name}
            stream={p.stream}
            micEnabled={p.micEnabled}
            cameraEnabled={p.cameraEnabled}
            muted={false}
          />
        ))}
      </div>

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
