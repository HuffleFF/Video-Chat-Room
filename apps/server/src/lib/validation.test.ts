import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { sanitizeName, validateMessage } from './validation.js';

describe('sanitizeName', () => {
  it('тримит и сохраняет валидное имя', () => {
    assert.equal(sanitizeName('  Алекс  '), 'Алекс');
  });

  it('разрешает лат/кир/цифры и . - _', () => {
    assert.equal(sanitizeName('John_Doe-1.0'), 'John_Doe-1.0');
  });

  it('вырезает спецсимволы', () => {
    assert.equal(sanitizeName('<script>'), 'script');
  });

  it('схлопывает пробелы', () => {
    assert.equal(sanitizeName('a   b'), 'a b');
  });

  it('пустое и пробельное → null', () => {
    assert.equal(sanitizeName(''), null);
    assert.equal(sanitizeName('   '), null);
  });

  it('усекает имя до 30 символов', () => {
    assert.equal(sanitizeName('a'.repeat(40))?.length, 30);
  });

  it('граница 30 символов сохраняется', () => {
    assert.equal(sanitizeName('a'.repeat(30))?.length, 30);
  });

  it('не строка → null', () => {
    assert.equal(sanitizeName(123), null);
    assert.equal(sanitizeName(null), null);
  });
});

describe('validateMessage', () => {
  it('валидное сообщение → ok с обрезкой', () => {
    const r = validateMessage('  привет  ');
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.text, 'привет');
  });

  it('пустое и пробельное → отказ', () => {
    assert.equal(validateMessage('').ok, false);
    assert.equal(validateMessage('   ').ok, false);
  });

  it('длиннее MAX_MESSAGE_LEN → отказ', () => {
    assert.equal(validateMessage('a'.repeat(1001)).ok, false);
  });

  it('ровно 1000 символов → ok', () => {
    assert.equal(validateMessage('a'.repeat(1000)).ok, true);
  });

  it('вырезает управляющие символы', () => {
    const r = validateMessage(`a${String.fromCharCode(1)}b`);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.text, 'a b');
  });

  it('не строка → отказ', () => {
    assert.equal(validateMessage(42).ok, false);
  });
});
