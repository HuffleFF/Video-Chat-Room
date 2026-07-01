import type {
  IceCandidate,
  QualityTier,
  RequestQualityPayloadS2C,
  SignalAnswerPayloadS2C,
  SignalIcePayloadS2C,
  SignalOfferPayloadS2C,
  UserJoinedPayloadS2C,
  UserLeftPayloadS2C,
} from '@video-chat-room/shared';

import type { AppSocket } from '../signaling/socketClient';

import { getIceServers } from './iceConfig';
import { allocate, defaultTier, minTier, TIER_PARAMS, TIER_RANK } from './qualityBudget';

const MAX_VIDEO_FRAMERATE = 30;
/** Коалесценция запросов получателя перед отправкой (быстрые клики по раскладке). */
const REQUEST_DEBOUNCE_MS = 300;
/** Коалесценция пересчёта бюджета отправителем. */
const ALLOC_DEBOUNCE_MS = 400;
/** Повышение качества применяем, только если улучшение продержалось это время. */
const UPGRADE_HOLD_MS = 2000;
/** Как часто опрашиваем getStats для оценки сети. */
const STATS_INTERVAL_MS = 2500;
/** Пороги доступной исходящей полосы (по связи) для сетевого потолка тира. */
const AVAIL_MID = 1_000_000; // ниже — не выше mid
const AVAIL_LOW = 550_000; // ниже — только low
/** Порог доли потерь пакетов, при котором запрещаем high. */
const LOSS_LIMIT = 0.08;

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
  /** Зарезервированный аудио-sender на пира — для позднего включения микрофона. */
  private readonly audioSenders = new Map<string, RTCRtpSender>();
  /** ICE-кандидаты, пришедшие до setRemoteDescription — применяем после. */
  private readonly pendingIce = new Map<string, IceCandidate[]>();
  private localStream: MediaStream | null = null;

  /** Роль отправителя: тир, который каждый получатель попросил слать ЕМУ. */
  private readonly requestedTiers = new Map<string, QualityTier>();
  /** Роль отправителя: тир, реально применённый к sender на каждого пира. */
  private readonly appliedTiers = new Map<string, QualityTier>();
  /** Роль получателя: последний тир, запрошенный у каждого пира (без дублей). */
  private readonly sentTiers = new Map<string, QualityTier>();
  private pendingDisplayTiers: Map<string, QualityTier> | null = null;
  private requestTimer: ReturnType<typeof setTimeout> | null = null;
  private allocTimer: ReturnType<typeof setTimeout> | null = null;
  private upgradeTimer: ReturnType<typeof setTimeout> | null = null;

  /** Роль отправителя: сетевой потолок тира по связи (плохой интернет ⇒ ниже). */
  private readonly networkCap = new Map<string, QualityTier>();
  /** Сглаженная (EMA) оценка доступной исходящей полосы по связи. */
  private readonly availEma = new Map<string, number>();
  private statsTimer: ReturnType<typeof setInterval> | null = null;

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
    this.socket.on('request-quality', this.handleRequestQuality);
    // Периодически оцениваем сеть по getStats и опускаем тир при плохом канале.
    this.statsTimer = setInterval(() => void this.monitorNetwork(), STATS_INTERVAL_MS);
  }

  /** Остановить: отписаться, погасить таймеры и закрыть все соединения. */
  stop(): void {
    this.socket.off('user-joined', this.handleUserJoined);
    this.socket.off('user-left', this.handleUserLeft);
    this.socket.off('signal-offer', this.handleOffer);
    this.socket.off('signal-answer', this.handleAnswer);
    this.socket.off('signal-ice', this.handleIce);
    this.socket.off('request-quality', this.handleRequestQuality);
    for (const timer of [this.requestTimer, this.allocTimer, this.upgradeTimer]) {
      if (timer) clearTimeout(timer);
    }
    this.requestTimer = this.allocTimer = this.upgradeTimer = null;
    if (this.statsTimer) clearInterval(this.statsTimer);
    this.statsTimer = null;
    for (const peerId of [...this.peers.keys()]) this.closePeer(peerId);
  }

  /**
   * Подменить локальный видеотрек у всех пиров (тумблер камеры — useLocalMedia.onVideoTrackChanged).
   * Видео-sender зарезервирован при создании пира, поэтому ренеготиация не требуется.
   * `null` — камера выключена; новый трек — включена.
   */
  replaceVideoTrack(track: MediaStreamTrack | null): void {
    for (const [peerId, sender] of this.videoSenders) {
      void sender.replaceTrack(track).catch((err) => {
        console.warn('[pcm] replaceTrack не удался', err);
      });
      // При включении камеры возвращаем ранее рассчитанный тир на новый трек.
      const tier = this.appliedTiers.get(peerId);
      if (track && tier) this.applyTier(sender, tier);
    }
  }

  /**
   * Подменить локальный аудиотрек у всех пиров (позднее включение микрофона —
   * useLocalMedia.onAudioTrackChanged). Аудио-sender зарезервирован при создании пира.
   */
  replaceAudioTrack(track: MediaStreamTrack | null): void {
    for (const sender of this.audioSenders.values()) {
      void sender.replaceTrack(track).catch((err) => {
        console.warn('[pcm] replaceTrack (audio) не удался', err);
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
    // Резервируем sender'ы для видео и аудио: если устройство включено — это sender
    // добавленного трека; если выключено/запрещено — трансивер, чтобы позже включить
    // камеру/микрофон через replaceTrack без ренеготиации.
    const videoSender = this.reserveSender(pc, 'video');
    this.videoSenders.set(peerId, videoSender);
    this.audioSenders.set(peerId, this.reserveSender(pc, 'audio'));
    // Пока получатель не прислал запрос — дефолт по числу пиров, применяем сразу,
    // чтобы не было окна с некапнутым битрейтом; бюджет уточнит пересчёт.
    if (!this.requestedTiers.has(peerId)) {
      this.requestedTiers.set(peerId, defaultTier(this.videoSenders.size));
    }
    const tier = minTier(this.requestedTiers.get(peerId)!, this.networkCap.get(peerId) ?? 'high');
    this.applyTier(videoSender, tier);
    this.appliedTiers.set(peerId, tier);
    this.scheduleAllocation();
  }

  /**
   * Найти или зарезервировать sender нужного вида. Если у нас есть трек — берём его
   * sender; если из входящего оффера уже есть трансивер этого вида без нашего трека —
   * переиспользуем его sender (иначе addTransceiver создал бы лишний m-line и сломал
   * согласование); иначе создаём новый sendrecv-трансивер.
   */
  private reserveSender(pc: RTCPeerConnection, kind: 'audio' | 'video'): RTCRtpSender {
    const withTrack = pc.getSenders().find((s) => s.track?.kind === kind);
    if (withTrack) return withTrack;
    const fromOffer = pc
      .getTransceivers()
      .find((t) => t.receiver.track?.kind === kind && !t.sender.track);
    if (fromOffer) return fromOffer.sender;
    return pc.addTransceiver(kind, { direction: 'sendrecv' }).sender;
  }

  // ─────────────────── качество видео: receiver-driven + бюджет аплинка ───────────────────

  /**
   * Роль получателя: сообщить, в каком размере мы показываем каждого пира.
   * Дебаунсим и шлём `request-quality` только при смене тира — отправитель под них
   * подстроит своё исходящее видео (крупная плитка → чётче, мелкая → экономнее).
   */
  updateDisplayTiers(tiers: Map<string, QualityTier>): void {
    this.pendingDisplayTiers = tiers;
    if (this.requestTimer) return;
    this.requestTimer = setTimeout(() => {
      this.requestTimer = null;
      this.flushDisplayTiers();
    }, REQUEST_DEBOUNCE_MS);
  }

  private flushDisplayTiers(): void {
    const tiers = this.pendingDisplayTiers;
    this.pendingDisplayTiers = null;
    if (!tiers) return;
    for (const [peerId, tier] of tiers) {
      if (this.sentTiers.get(peerId) === tier) continue;
      this.sentTiers.set(peerId, tier);
      this.socket.emit('request-quality', { to: peerId, tier });
    }
  }

  /** Роль отправителя: получатель попросил слать ему видео в тире `tier`. */
  private readonly handleRequestQuality = (payload: RequestQualityPayloadS2C): void => {
    if (!(payload.tier in TIER_PARAMS)) return; // защита от мусора
    this.requestedTiers.set(payload.from, payload.tier);
    this.scheduleAllocation();
  };

  private scheduleAllocation(): void {
    if (this.allocTimer) return;
    this.allocTimer = setTimeout(() => {
      this.allocTimer = null;
      this.runAllocation();
    }, ALLOC_DEBOUNCE_MS);
  }

  /**
   * Пересчитать гранты под бюджет и применить. Понижения — сразу (быстро снять
   * конгестию, когда пира смотрят многие). Повышения — отложенно (UPGRADE_HOLD_MS),
   * чтобы не дёргать качество у границы бюджета; по таймеру повышение перепроверяется
   * по текущему состоянию и применяется, если всё ещё актуально.
   */
  private runAllocation(): void {
    const granted = allocate(this.requestedTiers);
    let hasPendingUpgrade = false;
    for (const [peerId, sender] of this.videoSenders) {
      const budgetTier = granted.get(peerId) ?? defaultTier(this.videoSenders.size);
      const target = minTier(budgetTier, this.networkCap.get(peerId) ?? 'high');
      const applied = this.appliedTiers.get(peerId) ?? 'mid';
      if (TIER_RANK[target] <= TIER_RANK[applied]) {
        this.applyTier(sender, target);
        this.appliedTiers.set(peerId, target);
      } else {
        hasPendingUpgrade = true;
      }
    }
    if (hasPendingUpgrade && !this.upgradeTimer) {
      this.upgradeTimer = setTimeout(() => {
        this.upgradeTimer = null;
        this.applyUpgrades();
      }, UPGRADE_HOLD_MS);
    }
  }

  private applyUpgrades(): void {
    const granted = allocate(this.requestedTiers);
    for (const [peerId, sender] of this.videoSenders) {
      const budgetTier = granted.get(peerId) ?? defaultTier(this.videoSenders.size);
      const target = minTier(budgetTier, this.networkCap.get(peerId) ?? 'high');
      const applied = this.appliedTiers.get(peerId) ?? 'mid';
      if (TIER_RANK[target] > TIER_RANK[applied]) {
        this.applyTier(sender, target);
        this.appliedTiers.set(peerId, target);
      }
    }
  }

  /** Применить параметры кодирования тира к sender (без ренеготиации). */
  private applyTier(sender: RTCRtpSender, tier: QualityTier): void {
    const { maxBitrate, scaleResolutionDownBy } = TIER_PARAMS[tier];
    const params = sender.getParameters();
    // encodings может быть пустым до первой ренеготиации — заводим одну запись.
    const [first = {}, ...rest] = params.encodings ?? [];
    first.maxBitrate = maxBitrate;
    first.maxFramerate = MAX_VIDEO_FRAMERATE;
    first.scaleResolutionDownBy = scaleResolutionDownBy;
    params.encodings = [first, ...rest];
    void sender.setParameters(params).catch((err) => {
      console.warn('[pcm] setParameters (тир качества) не удался', err);
    });
  }

  /**
   * Оценить сеть по каждой связи (getStats) и обновить сетевой потолок тира.
   * Плохой канал (низкая доступная полоса, bandwidth-ограничение кодера, потери)
   * опускает потолок; при восстановлении он поднимается, а фактическое повышение
   * тира произойдёт через отложенный upgrade в runAllocation (антидребезг).
   */
  private async monitorNetwork(): Promise<void> {
    for (const [peerId, pc] of this.peers) {
      let stats: RTCStatsReport;
      try {
        stats = await pc.getStats();
      } catch {
        continue;
      }
      let limitation: string | undefined;
      let fractionLost: number | undefined;
      let availOut: number | undefined;
      stats.forEach((r) => {
        if (r.type === 'outbound-rtp' && r.kind === 'video') {
          limitation = r.qualityLimitationReason;
        } else if (r.type === 'remote-inbound-rtp' && r.kind === 'video') {
          fractionLost = r.fractionLost;
        } else if (
          r.type === 'candidate-pair' &&
          r.availableOutgoingBitrate != null &&
          (r.nominated || r.state === 'succeeded')
        ) {
          availOut = r.availableOutgoingBitrate;
        }
      });

      const cap = this.networkCapFor(peerId, availOut, limitation, fractionLost);
      if (this.networkCap.get(peerId) !== cap) {
        this.networkCap.set(peerId, cap);
        this.scheduleAllocation();
      }
    }
  }

  /** Сетевой потолок тира по метрикам связи. Нет данных о полосе → не ограничиваем. */
  private networkCapFor(
    peerId: string,
    availOut: number | undefined,
    limitation: string | undefined,
    fractionLost: number | undefined,
  ): QualityTier {
    // Сглаживаем доступную полосу (EMA), чтобы не дёргаться на всплесках.
    let avail = availOut;
    if (avail != null) {
      const prev = this.availEma.get(peerId);
      avail = prev == null ? avail : prev * 0.7 + avail * 0.3;
      this.availEma.set(peerId, avail);
    } else {
      avail = this.availEma.get(peerId); // нет свежего значения — берём прошлое
    }

    let cap: QualityTier = 'high';
    if (avail != null) {
      if (avail < AVAIL_LOW) cap = 'low';
      else if (avail < AVAIL_MID) cap = 'mid';
    }
    // Прямые признаки деградации: кодер ограничен полосой или заметные потери.
    const lossy = fractionLost != null && fractionLost > LOSS_LIMIT;
    if ((limitation === 'bandwidth' || lossy) && cap === 'high') cap = 'mid';
    return cap;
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
    this.audioSenders.delete(peerId);
    this.pendingIce.delete(peerId);
    this.requestedTiers.delete(peerId);
    this.appliedTiers.delete(peerId);
    this.sentTiers.delete(peerId);
    this.networkCap.delete(peerId);
    this.availEma.delete(peerId);
    this.onRemoteStream(peerId, null);
    // Пир ушёл — освободился бюджет, можно поднять качество оставшимся.
    this.scheduleAllocation();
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
