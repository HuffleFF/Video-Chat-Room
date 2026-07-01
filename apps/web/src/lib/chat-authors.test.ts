import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatMessage } from '@video-chat-room/shared';

import { computeAuthorTags } from './chat-authors';

const user = (authorId: string, authorName: string, id: string): ChatMessage => ({
  id,
  kind: 'user',
  authorId,
  authorName,
  text: 'x',
  ts: 1,
});

describe('computeAuthorTags', () => {
  it('уникальные ники → без номеров', () => {
    const tags = computeAuthorTags([user('a', 'Alice', '1'), user('b', 'Bob', '2')]);
    assert.equal(tags.size, 0);
  });

  it('одинаковые ники → номера по первому появлению', () => {
    const tags = computeAuthorTags([
      user('a', 'Иван', '1'),
      user('b', 'Иван', '2'),
      user('a', 'Иван', '3'),
    ]);
    assert.equal(tags.get('a'), 1);
    assert.equal(tags.get('b'), 2);
    assert.equal(tags.size, 2);
  });

  it('нумеруются только конфликтные имена', () => {
    const tags = computeAuthorTags([
      user('a', 'Иван', '1'),
      user('b', 'Иван', '2'),
      user('c', 'Пётр', '3'),
    ]);
    assert.ok(tags.has('a') && tags.has('b'));
    assert.equal(tags.has('c'), false);
  });

  it('сообщения без authorId (старая сборка сервера) → без номеров', () => {
    const legacy: ChatMessage = { id: '1', kind: 'user', authorName: 'Иван', text: 'x', ts: 1 };
    const legacy2: ChatMessage = { id: '2', kind: 'user', authorName: 'Иван', text: 'y', ts: 2 };
    assert.equal(computeAuthorTags([legacy, legacy2]).size, 0);
  });

  it('системные сообщения игнорируются', () => {
    const sys: ChatMessage = { id: 's', kind: 'system', text: 'вошёл', ts: 1 };
    assert.equal(computeAuthorTags([sys, user('a', 'Alice', '1')]).size, 0);
  });
});
