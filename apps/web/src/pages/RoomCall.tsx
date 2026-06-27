import { Link, useNavigate } from 'react-router-dom';

import { MAX_PARTICIPANTS } from '@video-chat-room/shared';

import { ChatPanel } from '../components/ChatPanel';
import { ControlBar } from '../components/ControlBar';
import { ParticipantList, type ParticipantItem } from '../components/ParticipantList';
import { VideoGrid, type GridTile } from '../components/VideoGrid';
import { useRoom } from '../hooks/useRoom';

/** Экран активного звонка: оркестрация через useRoom + видеосетка и контролы. */
export function RoomCall({ roomId, displayName }: { roomId: string; displayName: string }) {
  const navigate = useNavigate();
  const { connectionState, joinError, selfId, localMedia, peers, chatMessages, sendChat, retry } =
    useRoom(roomId, displayName);

  if (joinError === 'ROOM_FULL') {
    return (
      <main className="screen">
        <h1>Комната заполнена</h1>
        <p>В комнате уже {MAX_PARTICIPANTS} участника. Попробуйте войти позже.</p>
        <div className="screen__actions">
          <button onClick={retry}>Попробовать снова</button>
          <Link to="/">На главную</Link>
        </div>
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

  const participants: ParticipantItem[] = [
    {
      id: selfId,
      name: displayName,
      micEnabled: localMedia.micEnabled,
      cameraEnabled: localMedia.cameraEnabled,
      isSelf: true,
    },
    ...peers.map((p) => ({
      id: p.id,
      name: p.name,
      micEnabled: p.micEnabled,
      cameraEnabled: p.cameraEnabled,
    })),
  ];

  return (
    <div className="room">
      <div className="room__main">
        <header className="room__header">
          Комната — {peers.length + 1}/{MAX_PARTICIPANTS}
        </header>

        <VideoGrid tiles={tiles} />

        <ControlBar
          micEnabled={localMedia.micEnabled}
          cameraEnabled={localMedia.cameraEnabled}
          onToggleMic={localMedia.toggleMic}
          onToggleCamera={() => void localMedia.toggleCamera()}
          onLeave={() => navigate('/')}
        />
      </div>

      <aside className="room__side">
        <ParticipantList participants={participants} />
        <ChatPanel messages={chatMessages} onSend={sendChat} />
      </aside>
    </div>
  );
}
