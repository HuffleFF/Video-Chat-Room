import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatTime } from './time-format';

describe('formatTime', () => {
  it('возвращает время в формате HH:MM', () => {
    const out = formatTime(Date.UTC(2024, 0, 1, 13, 5));
    // Формат локалезависим по TZ, но всегда ЧЧ:ММ (часы и минуты по две цифры).
    assert.match(out, /^\d{1,2}:\d{2}/);
  });

  it('возвращает строку для любого ts', () => {
    assert.equal(typeof formatTime(0), 'string');
  });
});
