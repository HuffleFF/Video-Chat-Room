import type {
  IceCandidate,
  SignalAnswerPayloadS2C,
  SignalIcePayloadS2C,
  SignalOfferPayloadS2C,
  UserJoinedPayloadS2C,
  UserLeftPayloadS2C,
} from '@video-chat-room/shared';

import type { AppSocket } from '../signaling/socketClient';

import { getIceServers } from './iceConfig';

const MAX_VIDEO_FRAMERATE = 30;

/**
 * Профиль исходящего видео по числу исходящих потоков (= число пиров) в mesh.
 * Каждый участник шлёт свою камеру каждому отдельным потоком, поэтому при росте
 * комнаты снижаем разрешение (scaleResolutionDownBy от 720p-захвата) и битрейт
 * каждого потока — так суммарный аплинк держится ~постоянным (~1.2–1.4 Мбит/с) и
 * не наступает конгестия, из-за которой оценщик полосы душит битрейт до нуля.
 * PRD битрейт не нормирует — значения на усмотрение разработчика (design §13).
 */
function videoTier(peerCount: number): { maxBitrate: number; scaleResolutionDownBy: number } {
  if (peerCount <= 1) return { maxBitrate: 1_200_000, scaleResolutionDownBy: 1 }; // 720p
  if (peerCount === 2) return { maxBitrate: 700_000, scaleResolutionDownBy: 1.5 }; // ~480p
  return { maxBitrate: 400_000, scaleResolutionDownBy: 2 }; // ~360p, 3+ пиров
}

export interface PeerConnectionManagerOptions {
  socket: AppSocket;
  /** Удалённый поток пира (или null, если соединение закрылось). */
  onRemoteStream: (peerId: string, stream: MediaStream | null) => void;
  iceServers?: RTCIceServer[];
}

/**
 * Менеджер mesh из RTCPeerConnection: по одному соединению на удалённого пира (TDD §3, §6, §7.1).
 * Сам подписывается на сигнальные события сокета; потребитель даёт локальный поток и колбэк
 * удалённых потоков. Trickle ICE и SDP идут через socketClient.
 */
export class PeerConnectionManager {
  private readonly socket: AppSocket;
  private readonly onRemoteStream: (peerId: string, stream: MediaStream | null) => void;
  private readonly config: RTCConfiguration;

  private readonly peers = new Map<string, RTCPeerConnection>();
  /** Зарезервированный видео-sender на пира — для replaceTrack без ренеготиации (задача 11.4). */
  private readonly videoSenders = new Map<string, RTCRtpSender>();
  /** ICE-кандидаты, пришедшие до setRemoteDescription — применяем после. */
  private readonly pendingIce = new Map<string, IceCandidate[]>();
  private localStream: MediaStream | null = null;

  constructor(options: PeerConnectionManagerOptions) {
    this.socket = options.socket;
    this.onRemoteStream = options.onRemoteStream;
    this.config = { iceServers: options.iceServers ?? getIceServers() };
  }

  /** Начать работу: запомнить локальный поток и подписаться на события комнаты. */
  start(localStream: MediaStream | null): void {
    this.localStream = localStream;
    this.socket.on('user-joined', this.handleUserJoined);
    this.socket.on('user-left', this.handleUserLeft);
    this.socket.on('signal-offer', this.handleOffer);
    this.socket.on('signal-answer', this.handleAnswer);
    this.socket.on('signal-ice', this.handleIce);
  }

  /** Остановить: отписаться и закрыть все соединения. */
  stop(): void {
    this.socket.off('user-joined', this.handleUserJoined);
    this.socket.off('user-left', this.handleUserLeft);
    this.socket.off('signal-offer', this.handleOffer);
    this.socket.off('signal-answer', this.handleAnswer);
    this.socket.off('signal-ice', this.handleIce);
    for (const peerId of [...this.peers.keys()]) this.closePeer(peerId);
  }

  /**
   * Подменить локальный видеотрек у всех пиров (тумблер камеры — useLocalMedia.onVideoTrackChanged).
   * Видео-sender зарезервирован при создании пира, поэтому ренеготиация не требуется.
   * `null` — камера выключена; новый трек — включена.
   */
  replaceVideoTrack(track: MediaStreamTrack | null): void {
    for (const sender of this.videoSenders.values()) {
      void sender.replaceTrack(track).catch((err) => {
        console.warn('[pcm] replaceTrack не удался', err);
      });
    }
  }

  // ───────────────────────── внутреннее ─────────────────────────

  /** Создать RTCPeerConnection и навесить хендлеры (локальные треки добавляются отдельно). */
  private createPeer(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection(this.config);

    // Trickle ICE: локальные кандидаты адресно отправляем пиру (детали — 11.3).
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      const c = e.candidate;
      const candidate: IceCandidate = {
        candidate: c.candidate,
        sdpMid: c.sdpMid,
        sdpMLineIndex: c.sdpMLineIndex,
        usernameFragment: c.usernameFragment,
      };
      this.socket.emit('signal-ice', { to: peerId, candidate });
    };

    // Удалённый поток → в UI (11.4).
    pc.ontrack = (e) => {
      this.onRemoteStream(peerId, e.streams[0] ?? null);
    };

    // 11.5 — строгий NAT / недоступный STUN: эта пара не соединится, но приложение
    // не падает, и остальные соединения (каждое — отдельный RTCPeerConnection) работают.
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        console.warn(
          `[pcm] ICE с ${peerId} не установлен (строгий NAT / STUN недоступен); остальные пары не затронуты`,
        );
      }
    };

    this.peers.set(peerId, pc);
    return pc;
  }

  /**
   * Добавить локальные треки к соединению и зафиксировать видео-sender для replaceTrack.
   * У офера — до createOffer; у ответа — ПОСЛЕ setRemoteDescription(offer), чтобы треки
   * прицепились к трансиверам из оффера (sendrecv), иначе ответ уйдёт без нашего медиа.
   */
  private addLocalTracks(pc: RTCPeerConnection, peerId: string): void {
    const stream = this.localStream;
    if (stream) {
      for (const track of stream.getTracks()) pc.addTrack(track, stream);
    }
    // Видео-sender: если камера включена — это sender добавленного трека; если выключена —
    // резервируем трансивер, чтобы потом включить камеру через replaceTrack.
    let videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (!videoSender) {
      videoSender = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
    }
    this.videoSenders.set(peerId, videoSender);
    // Новый пир меняет число исходящих потоков — пересчитываем профиль у всех.
    this.refreshVideoTiers();
  }

  /**
   * Пересчитать профиль видео (разрешение/битрейт) у всех senders под текущее
   * число пиров. Вызывается при входе/выходе участника. setParameters не требует
   * ренеготиации; encodings может быть пустым до неё — заводим одну запись.
   */
  private refreshVideoTiers(): void {
    const tier = videoTier(this.videoSenders.size);
    for (const sender of this.videoSenders.values()) {
      const params = sender.getParameters();
      const [first = {}, ...rest] = params.encodings ?? [];
      first.maxBitrate = tier.maxBitrate;
      first.maxFramerate = MAX_VIDEO_FRAMERATE;
      first.scaleResolutionDownBy = tier.scaleResolutionDownBy;
      params.encodings = [first, ...rest];
      void sender.setParameters(params).catch((err) => {
        console.warn('[pcm] setParameters (профиль видео) не удался', err);
      });
    }
  }

  /** Закрыть соединение с пиром и освободить ресурсы. */
  private closePeer(peerId: string): void {
    const pc = this.peers.get(peerId);
    if (!pc) return;
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.oniceconnectionstatechange = null;
    pc.close();
    this.peers.delete(peerId);
    this.videoSenders.delete(peerId);
    this.pendingIce.delete(peerId);
    this.onRemoteStream(peerId, null);
    // Пир ушёл — потоков стало меньше, можно поднять качество оставшимся.
    this.refreshVideoTiers();
  }

  /**
   * Правило инициатора (TDD §3): новичок присоединился ПОСЛЕ меня → я «ранний» и
   * создаю ему оффер. Новичок при join видит меня в списке участников и только отвечает.
   * Так на пару приходится ровно один инициатор — glare/двойных офферов не возникает.
   */
  private async makeOffer(peerId: string): Promise<void> {
    const pc = this.createPeer(peerId);
    this.addLocalTracks(pc, peerId);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.socket.emit('signal-offer', {
        to: peerId,
        sdp: { type: offer.type, sdp: offer.sdp },
      });
    } catch (err) {
      // 11.5: не валим приложение — эта пара просто не соединится.
      console.warn(`[pcm] makeOffer → ${peerId} не удался`, err);
    }
  }

  private readonly handleUserJoined = (info: UserJoinedPayloadS2C): void => {
    void this.makeOffer(info.id);
  };

  private readonly handleUserLeft = (info: UserLeftPayloadS2C): void => {
    this.closePeer(info.id);
  };

  /** Входящий оффер: я «новичок» в этой паре — создаю соединение и отвечаю (createAnswer). */
  private readonly handleOffer = async (payload: SignalOfferPayloadS2C): Promise<void> => {
    const existing = this.peers.get(payload.from);
    const pc = existing ?? this.createPeer(payload.from);
    try {
      await pc.setRemoteDescription(payload.sdp);
      // Локальные треки добавляем ПОСЛЕ setRemoteDescription и только для нового пира,
      // чтобы они прицепились к трансиверам оффера и ответ ушёл как sendrecv.
      if (!existing) this.addLocalTracks(pc, payload.from);
      await this.flushIce(payload.from);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.socket.emit('signal-answer', {
        to: payload.from,
        sdp: { type: answer.type, sdp: answer.sdp },
      });
    } catch (err) {
      console.warn(`[pcm] handleOffer от ${payload.from} не удался`, err);
    }
  };

  /** Входящий ответ на мой оффер: фиксируем remote SDP. */
  private readonly handleAnswer = async (payload: SignalAnswerPayloadS2C): Promise<void> => {
    const pc = this.peers.get(payload.from);
    if (!pc) return;
    try {
      await pc.setRemoteDescription(payload.sdp);
      await this.flushIce(payload.from);
    } catch (err) {
      console.warn(`[pcm] handleAnswer от ${payload.from} не удался`, err);
    }
  };

  /** Входящий ICE-кандидат: применяем сразу или откладываем до setRemoteDescription. */
  private readonly handleIce = async (payload: SignalIcePayloadS2C): Promise<void> => {
    const pc = this.peers.get(payload.from);
    if (!pc) return;
    if (!pc.remoteDescription) {
      const list = this.pendingIce.get(payload.from) ?? [];
      list.push(payload.candidate);
      this.pendingIce.set(payload.from, list);
      return;
    }
    try {
      await pc.addIceCandidate(payload.candidate);
    } catch (err) {
      console.warn(`[pcm] addIceCandidate (${payload.from}) не удался`, err);
    }
  };

  /** Применить отложенные ICE-кандидаты после установки remote SDP. */
  private async flushIce(peerId: string): Promise<void> {
    const pc = this.peers.get(peerId);
    const list = this.pendingIce.get(peerId);
    if (!pc || !list) return;
    this.pendingIce.delete(peerId);
    for (const candidate of list) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (err) {
        console.warn(`[pcm] отложенный addIceCandidate (${peerId}) не удался`, err);
      }
    }
  }
}
