import { useCallback, useEffect, useMemo, useReducer } from 'react';

import type {
  MediaStatePayloadS2C,
  ParticipantInfo,
  UserJoinedPayloadS2C,
  UserLeftPayloadS2C,
} from '@video-chat-room/shared';

import type { AppSocket } from '../signaling/socketClient';

/** Удалённый участник для UI: имя, медиа-флаги и (с 12.2) его поток. */
export interface RemotePeer {
  id: string;
  name: string;
  micEnabled: boolean;
  cameraEnabled: boolean;
  stream: MediaStream | null;
}

type PeersState = Record<string, RemotePeer>;

type PeersAction =
  | { type: 'reset'; participants: ParticipantInfo[] }
  | { type: 'joined'; participant: ParticipantInfo }
  | { type: 'left'; id: string }
  | { type: 'media'; id: string; micEnabled: boolean; cameraEnabled: boolean }
  | { type: 'stream'; id: string; stream: MediaStream | null };

function toPeer(p: ParticipantInfo, prev?: RemotePeer): RemotePeer {
  return {
    id: p.id,
    name: p.name,
    micEnabled: p.micEnabled,
    cameraEnabled: p.cameraEnabled,
    stream: prev?.stream ?? null,
  };
}

export function peersReducer(state: PeersState, action: PeersAction): PeersState {
  switch (action.type) {
    case 'reset': {
      // Начальный состав из ack join-room (существующие участники).
      const next: PeersState = {};
      for (const p of action.participants) next[p.id] = toPeer(p, state[p.id]);
      return next;
    }
    case 'joined':
      return {
        ...state,
        [action.participant.id]: toPeer(action.participant, state[action.participant.id]),
      };
    case 'left': {
      if (!state[action.id]) return state;
      const next = { ...state };
      delete next[action.id];
      return next;
    }
    case 'media': {
      const peer = state[action.id];
      if (!peer) return state;
      return {
        ...state,
        [action.id]: {
          ...peer,
          micEnabled: action.micEnabled,
          cameraEnabled: action.cameraEnabled,
        },
      };
    }
    case 'stream': {
      // Поток приходит из PCM.onRemoteStream после ontrack; участник уже добавлен
      // через user-joined/reset, поэтому для неизвестного id просто игнорируем.
      const peer = state[action.id];
      if (!peer || peer.stream === action.stream) return state;
      return { ...state, [action.id]: { ...peer, stream: action.stream } };
    }
    default:
      return state;
  }
}

export interface UsePeers {
  /** Удалённые участники (без self). */
  peers: RemotePeer[];
  /** Задать начальный состав из ack join-room. */
  reset: (participants: ParticipantInfo[]) => void;
  /** Привязать удалённый поток к участнику (колбэк PeerConnectionManager.onRemoteStream). */
  setRemoteStream: (id: string, stream: MediaStream | null) => void;
}

/**
 * Состояние удалённых участников комнаты (TDD §4, US-9, F-16).
 * Подписывается на user-joined/user-left/media-state и держит имена и медиа-флаги.
 * Удалённые потоки добавляются в 12.2.
 */
export function usePeers(socket: AppSocket): UsePeers {
  const [state, dispatch] = useReducer(peersReducer, {});

  useEffect(() => {
    const onJoined = (p: UserJoinedPayloadS2C): void =>
      dispatch({ type: 'joined', participant: p });
    const onLeft = (p: UserLeftPayloadS2C): void => dispatch({ type: 'left', id: p.id });
    const onMedia = (m: MediaStatePayloadS2C): void =>
      dispatch({
        type: 'media',
        id: m.id,
        micEnabled: m.micEnabled,
        cameraEnabled: m.cameraEnabled,
      });

    socket.on('user-joined', onJoined);
    socket.on('user-left', onLeft);
    socket.on('media-state', onMedia);
    return () => {
      socket.off('user-joined', onJoined);
      socket.off('user-left', onLeft);
      socket.off('media-state', onMedia);
    };
  }, [socket]);

  const reset = useCallback(
    (participants: ParticipantInfo[]) => dispatch({ type: 'reset', participants }),
    [],
  );

  const setRemoteStream = useCallback(
    (id: string, stream: MediaStream | null) => dispatch({ type: 'stream', id, stream }),
    [],
  );

  const peers = useMemo(() => Object.values(state), [state]);

  return { peers, reset, setRemoteStream };
}
