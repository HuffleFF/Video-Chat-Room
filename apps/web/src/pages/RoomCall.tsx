import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { MAX_PARTICIPANTS, type QualityTier } from '@video-chat-room/shared';

import { Banner } from '../components/Banner';
import { ChatPanel } from '../components/ChatPanel';
import { ControlBar } from '../components/ControlBar';
import { ParticipantList, type ParticipantItem } from '../components/ParticipantList';
import { VideoGrid, type GridTile } from '../components/VideoGrid';
import { VideoTile } from '../components/VideoTile';
import type { BlockedDevice, LocalMediaError } from '../hooks/useLocalMedia';
import { useRoom } from '../hooks/useRoom';
import screen from '../styles/Screen.module.scss';

import styles from './RoomCall.module.scss';

/** Режим раскладки сцены и id плитки в спотлайте (актуален только для mode==='spotlight'). */
interface StageLayout {
  mode: 'sidebar' | 'spotlight' | 'equal';
  focusedId: string | null;
}

/**
 * Желаемое качество видео пира по размеру его плитки на экране (receiver-driven).
 * Двое в комнате — всегда 720p; в спотлайте крупная плитка high, полоска low;
 * равный/угловой режимы — mid.
 */
function displayTierFor(peerId: string, layout: StageLayout, remoteCount: number): QualityTier {
  if (remoteCount <= 1) return 'high';
  if (layout.mode === 'spotlight') return layout.focusedId === peerId ? 'high' : 'low';
  return 'mid';
}

/** Текст уведомления о заблокированном устройстве при попытке его включить. */
function deviceBlockedText(device: BlockedDevice): string {
  return device === 'mic'
    ? 'Доступ к микрофону недоступен. Проверьте разрешения браузера.'
    : 'Доступ к камере недоступен. Проверьте разрешения браузера.';
}

/** Текст баннера по причине отказа в доступе к устройствам. */
function mediaErrorText(error: LocalMediaError): string {
  switch (error) {
    case 'denied':
      return 'Доступ к камере и микрофону запрещён — вы в комнате без устройств.';
    case 'notfound':
      return 'Камера или микрофон не найдены — вы в комнате без устройств.';
    case 'novideo':
      return 'Камера недоступна — вы со звуком, но без видео.';
    default:
      return 'Не удалось получить доступ к камере и микрофону.';
  }
}

/** Экран активного звонка: оркестрация через useRoom + видеосетка и контролы. */
export function RoomCall({ roomId, displayName }: { roomId: string; displayName: string }) {
  const navigate = useNavigate();
  const {
    connectionState,
    joinError,
    selfId,
    localMedia,
    peers,
    chatMessages,
    sendChat,
    setDisplayTiers,
    retry,
  } = useRoom(roomId, displayName);
  const [mediaBannerDismissed, setMediaBannerDismissed] = useState(false);
  // Раскладка сцены. Клик по камере циклит три режима:
  //   sidebar   — своя камера маленькая в углу, удалённые в сетке (по умолчанию);
  //   spotlight — выбранная камера на всю сцену, остальные полосой сбоку;
  //   equal     — все панели (свои + удалённые) одного усреднённого размера.
  const [layout, setLayout] = useState<StageLayout>({ mode: 'sidebar', focusedId: null });
  const cycleTile = (id: string): void =>
    setLayout((prev) => {
      if (prev.mode === 'spotlight' && prev.focusedId === id) return { mode: 'equal', focusedId: null };
      if (prev.mode === 'equal') return { mode: 'sidebar', focusedId: null };
      return { mode: 'spotlight', focusedId: id };
    });

  // Звук: слышно ли остальных. Выключение звука («deafen») также глушит микрофон,
  // включение — возвращает его, если он был включён до этого.
  const [soundEnabled, setSoundEnabled] = useState(true);
  const micBeforeDeafenRef = useRef(false);
  const toggleSound = (): void => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (!next) {
      micBeforeDeafenRef.current = localMedia.micEnabled;
      if (localMedia.micEnabled) localMedia.toggleMic();
    } else if (micBeforeDeafenRef.current && !localMedia.micEnabled) {
      localMedia.toggleMic();
    }
  };

  // Сообщаем PCM желаемое качество каждого пира по размеру его плитки (receiver-driven).
  useEffect(() => {
    const tiers = new Map<string, QualityTier>();
    for (const p of peers) tiers.set(p.id, displayTierFor(p.id, layout, peers.length));
    setDisplayTiers(tiers);
  }, [peers, layout, setDisplayTiers]);

  // Уведомление о заблокированном устройстве гаснет само через 6с.
  const { deviceBlocked, clearDeviceBlocked } = localMedia;
  useEffect(() => {
    if (!deviceBlocked) return;
    const t = setTimeout(clearDeviceBlocked, 6000);
    return () => clearTimeout(t);
  }, [deviceBlocked, clearDeviceBlocked]);

  if (joinError === 'ROOM_FULL') {
    return (
      <main className={screen.screen}>
        <h1>Комната заполнена</h1>
        <p>В комнате уже {MAX_PARTICIPANTS} участника. Попробуйте войти позже.</p>
        <div className={screen.actions}>
          <button onClick={retry}>Попробовать снова</button>
          <Link to="/">На главную</Link>
        </div>
      </main>
    );
  }
  if (joinError === 'timeout' || connectionState === 'unavailable') {
    return (
      <main className={screen.screen}>
        <h1>Сервер недоступен</h1>
        <p>Не удалось подключиться к серверу. Попробуйте позже.</p>
        <Link to="/">На главную</Link>
      </main>
    );
  }
  if (joinError) {
    return (
      <main className={screen.screen}>
        <h1>Не удалось войти в комнату</h1>
        <Link to="/">На главную</Link>
      </main>
    );
  }
  if (!selfId) {
    return (
      <main className={screen.screen}>
        <p>Подключение к комнате…</p>
      </main>
    );
  }

  const selfTile: GridTile = {
    id: selfId,
    name: `${displayName} (вы)`,
    stream: localMedia.stream,
    micEnabled: localMedia.micEnabled,
    cameraEnabled: localMedia.cameraEnabled,
    isSelf: true,
    onClick: () => cycleTile(selfId),
  };
  const remoteTiles: GridTile[] = peers.map((p) => ({
    id: p.id,
    name: p.name,
    stream: p.stream,
    micEnabled: p.micEnabled,
    cameraEnabled: p.cameraEnabled,
    outputMuted: !soundEnabled,
    onClick: () => cycleTile(p.id),
  }));

  // Плитка в фокусе и все остальные (своя + удалённые). Если участник,
  // бывший в фокусе, вышел — focusedTile станет undefined и сцена вернётся к сетке.
  const allTiles: GridTile[] = [selfTile, ...remoteTiles];
  const focusedTile =
    layout.mode === 'spotlight' && layout.focusedId
      ? allTiles.find((t) => t.id === layout.focusedId)
      : undefined;
  const otherTiles = focusedTile ? allTiles.filter((t) => t.id !== focusedTile.id) : [];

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
    <div className={styles.room}>
      <div className={styles.main}>
        {localMedia.error && !mediaBannerDismissed && (
          <Banner
            tone={localMedia.error === 'novideo' ? 'warning' : 'error'}
            onClose={() => setMediaBannerDismissed(true)}
          >
            {mediaErrorText(localMedia.error)}
          </Banner>
        )}

        {localMedia.deviceBlocked && (
          <Banner tone="error" onClose={localMedia.clearDeviceBlocked}>
            {deviceBlockedText(localMedia.deviceBlocked)}
          </Banner>
        )}

        <header className={styles.header}>
          Комната — {peers.length + 1}/{MAX_PARTICIPANTS}
        </header>

        <div className={styles.stage}>
          {remoteTiles.length === 0 ? (
            // Одни в комнате — своя камера крупно; делитесь ссылкой, чтобы позвать.
            <VideoGrid tiles={[selfTile]} />
          ) : layout.mode === 'equal' ? (
            // Равный режим: все панели (свои + удалённые) одного размера в сетке.
            // Клик по любой плитке возвращает к угловой раскладке (следующий шаг цикла).
            <VideoGrid tiles={allTiles} />
          ) : focusedTile ? (
            // Спотлайт: выбранная камера на всю сцену, остальные — полосой сбоку.
            // Клик по главной плитке переводит в равный режим (следующий шаг цикла).
            <div className={styles.spotlight}>
              <div className={styles.spotlightMain}>
                <VideoTile {...focusedTile} />
              </div>
              <div className={styles.spotlightStrip}>
                {otherTiles.map((tile) => (
                  <div key={tile.id} className={styles.stripItem}>
                    <VideoTile {...tile} />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <VideoGrid tiles={remoteTiles} />
              {/* Собственное видео отдельно (self-view, PRD F-07) — закреплено в углу. */}
              <div className={styles.self}>
                <VideoTile {...selfTile} />
              </div>
            </>
          )}
        </div>

        <ControlBar
          micEnabled={localMedia.micEnabled}
          cameraEnabled={localMedia.cameraEnabled}
          soundEnabled={soundEnabled}
          onToggleMic={localMedia.toggleMic}
          onToggleCamera={() => void localMedia.toggleCamera()}
          onToggleSound={toggleSound}
          onLeave={() => navigate('/')}
        />
      </div>

      <aside className={styles.side}>
        <ParticipantList participants={participants} />
        <ChatPanel messages={chatMessages} onSend={sendChat} />
      </aside>
    </div>
  );
}
