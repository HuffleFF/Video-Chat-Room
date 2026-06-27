import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { validateDisplayName } from './validateName';

describe('validateDisplayName', () => {
  it('принимает валидное имя', () => {
    assert.equal(validateDisplayName('Алекс').ok, true);
    assert.equal(validateDisplayName('John_Doe-1.0').ok, true);
  });

  it('отклоняет пустое и пробельное', () => {
    assert.equal(validateDisplayName('').ok, false);
    assert.equal(validateDisplayName('   ').ok, false);
  });

  it('отклоняет спецсимволы и эмодзи', () => {
    assert.equal(validateDisplayName('<script>').ok, false);
    assert.equal(validateDisplayName('emoji😀').ok, false);
  });

  it('отклоняет длиннее 30 символов', () => {
    assert.equal(validateDisplayName('a'.repeat(31)).ok, false);
    assert.equal(validateDisplayName('a'.repeat(30)).ok, true);
  });
});
