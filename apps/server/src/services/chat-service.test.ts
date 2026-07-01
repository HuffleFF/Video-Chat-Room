import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RoomManager } from '../domain/room-manager.js';
import { ChatService } from './chat-service.js';

function setup() {
  const mgr = new RoomManager();
  mgr.join('r', 's1', 'Alice'); // создаём комнату + участника
  const chat = new ChatService(mgr);
  chat.register('s1');
  return { mgr, chat };
}

describe('ChatService', () => {
  it('handle: ok → нормализованное сообщение и запись в историю', () => {
    const { mgr, chat } = setup();
    const r = chat.handle('r', 's1', 'Alice', '  привет  ');
    assert.equal(r.status, 'ok');
    if (r.status !== 'ok') return;
    assert.equal(r.message.text, 'привет');
    assert.equal(r.message.authorName, 'Alice');
    assert.equal(r.message.authorId, 's1'); // socketId различает одинаковые ники

    assert.equal(mgr.getRoom('r')?.messages.length, 1);
  });

  it('handle: пустое сообщение → invalid (без записи в историю)', () => {
    const { mgr, chat } = setup();
    const r = chat.handle('r', 's1', 'Alice', '   ');
    assert.equal(r.status, 'invalid');
    assert.equal(mgr.getRoom('r')?.messages.length, 0);
  });

  it('handle: второе сообщение подряд → throttled (мин. интервал 300мс)', () => {
    const { chat } = setup();
    assert.equal(chat.handle('r', 's1', 'Alice', 'раз').status, 'ok');
    assert.equal(chat.handle('r', 's1', 'Alice', 'два').status, 'throttled');
  });

  it('handle: комнаты нет → dropped', () => {
    const { chat } = setup();
    const r = chat.handle('missing', 's1', 'Alice', 'эй');
    assert.equal(r.status, 'dropped');
  });
});
