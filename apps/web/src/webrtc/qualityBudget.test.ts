import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { QualityTier } from '@video-chat-room/shared';

import { allocate, defaultTier, minTier, UPLINK_BUDGET } from './qualityBudget';

const m = (obj: Record<string, QualityTier>): Map<string, QualityTier> =>
  new Map(Object.entries(obj));

describe('qualityBudget.allocate', () => {
  it('один пир (двое в комнате) → бюджет не применяется, 720p сохраняется', () => {
    assert.deepEqual([...allocate(m({ a: 'high' }))], [['a', 'high']]);
  });

  it('в пределах бюджета → запрошенные тиры без изменений', () => {
    // high(1.2) + low(0.4) = 1.6 ≤ 2.0
    const g = allocate(m({ a: 'high', b: 'low' }));
    assert.equal(g.get('a'), 'high');
    assert.equal(g.get('b'), 'low');
  });

  it('все трое просят high → понижение до вписывания в бюджет', () => {
    // 3×1.2 = 3.6 > 2.0 → шаги вниз до ≤ 2.0
    const g = allocate(m({ a: 'high', b: 'high', c: 'high' }));
    let sum = 0;
    for (const t of g.values()) sum += { low: 400_000, mid: 700_000, high: 1_200_000 }[t];
    assert.ok(sum <= UPLINK_BUDGET, `sum=${sum}`);
    // Понижения детерминированы (тай-брейк по id) — a просаживается первым/сильнее.
    assert.deepEqual([...g], [
      ['a', 'low'],
      ['b', 'mid'],
      ['c', 'mid'],
    ]);
  });

  it('восстановление: когда зрителей меньше, оставшийся получает high', () => {
    // Двое перестали смотреть (low), один смотрит (high): 1.2 + 0.4 + 0.4 = 2.0 ≤ 2.0
    const g = allocate(m({ a: 'high', b: 'low', c: 'low' }));
    assert.equal(g.get('a'), 'high');
  });

  it('пол — low: даже при перегрузе не опускается ниже low', () => {
    const g = allocate(m({ a: 'high', b: 'high', c: 'high' }), 100); // абсурдно малый бюджет
    for (const t of g.values()) assert.equal(t, 'low');
  });
});

describe('qualityBudget.defaultTier', () => {
  it('по числу пиров: 1→high, 2→mid, 3+→low', () => {
    assert.equal(defaultTier(1), 'high');
    assert.equal(defaultTier(2), 'mid');
    assert.equal(defaultTier(3), 'low');
  });
});

describe('qualityBudget.minTier', () => {
  it('возвращает более низкий тир', () => {
    assert.equal(minTier('high', 'low'), 'low');
    assert.equal(minTier('mid', 'high'), 'mid');
    assert.equal(minTier('high', 'high'), 'high');
  });
});
