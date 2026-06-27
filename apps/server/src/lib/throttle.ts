import { CHAT_THROTTLE } from '@video-chat-room/shared';

/**
 * Простой анти-флуд throttle для сообщений чата (TDD §10, PRD F-40).
 * Комбинирует token-bucket (всплески до `capacity`) с жёстким минимальным
 * интервалом между сообщениями. Один экземпляр на сокет.
 *
 * `now` принимается параметром (по умолчанию Date.now()) — для детерминированных тестов.
 */
export class ChatThrottle {
  private tokens: number;
  private lastRefill: number;
  // -Infinity, чтобы самое первое сообщение всегда проходило минимальный интервал.
  private lastConsume = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly capacity: number = CHAT_THROTTLE.capacity,
    private readonly refillTokens: number = CHAT_THROTTLE.refillTokens,
    private readonly refillIntervalMs: number = CHAT_THROTTLE.refillIntervalMs,
    private readonly minIntervalMs: number = CHAT_THROTTLE.minIntervalMs,
    now: number = Date.now(),
  ) {
    this.tokens = capacity;
    this.lastRefill = now;
  }

  private refill(now: number): void {
    if (now <= this.lastRefill) return;
    const elapsed = now - this.lastRefill;
    const steps = Math.floor(elapsed / this.refillIntervalMs);
    if (steps > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + steps * this.refillTokens);
      this.lastRefill += steps * this.refillIntervalMs;
    }
  }

  /**
   * Попытаться «потратить» один токен на сообщение.
   * Возвращает `true`, если сообщение разрешено, `false` — если его нужно отбросить
   * (превышен минимальный интервал или ведро пусто).
   */
  tryConsume(now = Date.now()): boolean {
    if (now - this.lastConsume < this.minIntervalMs) return false;
    this.refill(now);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    this.lastConsume = now;
    return true;
  }
}
