import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatMessage } from '@video-chat-room/shared';

import { chatReducer } from './useChat';

describe('chatReducer', () => {
  it('reset заменяет историю', () => {
    const history: ChatMessage[] = [{ id: 'm1', kind: 'system', text: 'старт', ts: 1 }];
    const s = chatReducer([], { type: 'reset', messages: history });
    assert.deepEqual(s, history);
  });

  it('user добавляет пользовательское сообщение', () => {
    const s = chatReducer([], {
      type: 'user',
      payload: { id: 'm2', authorId: 's1', authorName: 'Alice', text: 'привет', ts: 2 },
    });
    assert.equal(s.length, 1);
    assert.deepEqual(s[0], {
      id: 'm2',
      kind: 'user',
      authorId: 's1',
      authorName: 'Alice',
      text: 'привет',
      ts: 2,
    });
  });

  it('system добавляет системное сообщение без авторства', () => {
    const s = chatReducer([], {
      type: 'system',
      payload: { id: 'm3', text: 'Bob покинул комнату', ts: 3 },
    });
    assert.deepEqual(s[0], { id: 'm3', kind: 'system', text: 'Bob покинул комнату', ts: 3 });
  });

  it('сообщения добавляются в порядке поступления', () => {
    let s = chatReducer([], {
      type: 'user',
      payload: { id: 'a', authorId: 's1', authorName: 'A', text: '1', ts: 1 },
    });
    s = chatReducer(s, {
      type: 'user',
      payload: { id: 'b', authorId: 's2', authorName: 'B', text: '2', ts: 2 },
    });
    assert.deepEqual(
      s.map((m) => m.id),
      ['a', 'b'],
    );
  });
});
