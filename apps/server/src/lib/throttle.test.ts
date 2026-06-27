import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ChatThrottle } from './throttle.js';

describe('ChatThrottle', () => {
  it('первое сообщение всегда проходит', () => {
    const t = new ChatThrottle(5, 1, 1000, 300, 0);
    assert.equal(t.tryConsume(0), true);
  });

  it('режет сообщения чаще минимального интервала', () => {
    const t = new ChatThrottle(5, 1, 1000, 300, 0);
    assert.equal(t.tryConsume(0), true);
    assert.equal(t.tryConsume(100), false); // < 300мс
    assert.equal(t.tryConsume(300), true);
  });

  it('исчерпывает ведро при соблюдении интервала (без refill)', () => {
    const t = new ChatThrottle(5, 1, 10_000, 300, 0);
    const seq = [0, 300, 600, 900, 1200, 1500].map((n) => t.tryConsume(n));
    assert.deepEqual(seq, [true, true, true, true, true, false]);
  });

  it('восстанавливает токены со временем', () => {
    const t = new ChatThrottle(1, 1, 1000, 0, 0);
    assert.equal(t.tryConsume(0), true); // 1 → 0
    assert.equal(t.tryConsume(1), false); // ведро пусто
    assert.equal(t.tryConsume(1000), true); // +1 токен через 1000мс
  });
});
