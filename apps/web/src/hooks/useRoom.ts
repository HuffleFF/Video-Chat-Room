import { useCallback, useEffect, useRef, useState } from 'react';

import type { ChatMessage, JoinErrorReason, QualityTier } from '@video-chat-room/shared';

import { SocketClient, type ConnectionState } from '../signaling/socketClient';
import { PeerConnectionManager } from '../webrtc/PeerConnectionManager';

import { useChat } from './useChat';
import { useLocalMedia, type LocalMedia } from './useLocalMedia';
import { usePeers, type RemotePeer } from './usePeers';

export type RoomJoinError = JoinErrorReason | 'timeout';

export interface UseRoomResult {
  connectionState: ConnectionState;
  joinError: RoomJoinError | null;
  selfId: string | null;
  localMedia: LocalMedia;
  peers: RemotePeer[];
  chatMessages: ChatMessage[];
  sendChat: (text: string) => void;
  /** Сообщить, в каком размере показывается каждый удалённый пир (receiver-driven качество). */
  setDisplayTiers: (tiers: Map<string, QualityTier>) => void;
  /** Повторить вход (например, после ROOM_FULL). */
  retry: () => void;
}

/**
 * Оркестрация комнаты (TDD §4): соединение, вход, mesh и состояние участников.
 * Связывает socketClient + useLocalMedia + PeerConnectionManager + usePeers.
 */
export function useRoom(roomId: string, displayName: string): UseRoomResult {
  // Стабильные на время жизни хука клиент и PCM.
  const clientRef = useRef<SocketClient | null>(null);
  clientRef.current ??= new SocketClient();
  const client = clientRef.current;
  const socket = client.socket;

  const { peers, reset: resetPeers, setRemoteStream } = usePeers(socket);
  const { messages: chatMessages, send: sendChat, reset: resetChat } = useChat(socket);

  const pcmRef = useRef<PeerConnectionManager | null>(null);
  pcmRef.current ??= new PeerConnectionManager({ socket, onRemoteStream: setRemoteStream });
  const pcm = pcmRef.current;

  const localMedia = useLocalMedia({
    onMediaState: (flags) => socket.emit('media-state', flags),
    onVideoTrackChanged: (track) => pcm.replaceVideoTrack(track),
    onAudioTrackChanged: (track) => pcm.replaceAudioTrack(track),
  });

  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [selfId, setSelfId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<RoomJoinError | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const joinedRef = useRef(false);

  const retry = useCallback(() => {
    joinedRef.current = false;
    setJoinError(null);
    setRetryNonce((n) => n + 1);
  }, []);

  const setDisplayTiers = useCallback(
    (tiers: Map<string, QualityTier>) => pcm.updateDisplayTiers(tiers),
    [pcm],
  );

  // Подключение к серверу + аккуратный выход при размонтировании.
  useEffect(() => {
    const unsub = client.onConnectionState(setConnectionState);
    client.connect();
    return () => {
      unsub();
      socket.emit('leave-room');
      pcm.stop();
      client.disconnect();
      joinedRef.current = false;
    };
  }, [client, socket, pcm]);

  // Вход в комнату, когда соединение установлено и доступ к медиа разрешён/отклонён.
  const mediaSettled = localMedia.stream !== null || localMedia.error !== null;
  useEffect(() => {
    if (joinedRef.current) return;
    if (connectionState !== 'connected' || !mediaSettled) return;
    joinedRef.current = true;

    void (async () => {
      try {
        const ack = await client.joinRoom({ roomId, displayName });
        if (!ack.ok) {
          setJoinError(ack.reason);
          return;
        }
        setSelfId(ack.selfId);
        // Сервер возвращает в participants всех, включая себя; для списка удалённых
        // участников исключаем себя, иначе появляется «фантом» с собственным ником.
        resetPeers(ack.participants.filter((p) => p.id !== ack.selfId));
        resetChat(ack.messages);
        pcm.start(localMedia.stream);
        // Начальный media-state: фактическое состояние устройств после getUserMedia.
        socket.emit('media-state', {
          micEnabled: localMedia.micEnabled,
          cameraEnabled: localMedia.cameraEnabled,
        });
      } catch {
        setJoinError('timeout');
      }
    })();
  }, [
    connectionState,
    mediaSettled,
    client,
    socket,
    pcm,
    resetPeers,
    resetChat,
    roomId,
    displayName,
    localMedia.stream,
    localMedia.micEnabled,
    localMedia.cameraEnabled,
    retryNonce,
  ]);

  return {
    connectionState,
    joinError,
    selfId,
    localMedia,
    peers,
    chatMessages,
    sendChat,
    setDisplayTiers,
    retry,
  };
}
