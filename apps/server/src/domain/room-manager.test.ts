import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MAX_PARTICIPANTS } from '@video-chat-room/shared';

import { RoomManager } from './room-manager.js';

describe('RoomManager', () => {
  it('лениво создаёт комнату при первом входе', () => {
    const rm = new RoomManager();
    assert.equal(rm.getRoom('r'), undefined);
    assert.equal(rm.join('r', 's1', 'Alice').ok, true);
    assert.ok(rm.getRoom('r'));
  });

  it('держит лимит и атомарно отклоняет лишнего (ROOM_FULL)', () => {
    const rm = new RoomManager();
    for (let i = 0; i < MAX_PARTICIPANTS; i++) {
      assert.equal(rm.join('r', `s${i}`, `U${i}`).ok, true);
    }
    const overflow = rm.join('r', 'sX', 'Extra');
    assert.equal(overflow.ok, false);
    if (!overflow.ok) assert.equal(overflow.reason, 'ROOM_FULL');
    assert.equal(rm.getRoom('r')?.size, MAX_PARTICIPANTS);
  });

  it('две попытки занять последний слот сериализуются — проходит только одна', () => {
    const rm = new RoomManager();
    for (let i = 0; i < MAX_PARTICIPANTS - 1; i++) rm.join('r', `s${i}`, `U${i}`);
    // join синхронный, без await в критической секции → детерминированная сериализация.
    const a = rm.join('r', 'A', 'A');
    const b = rm.join('r', 'B', 'B');
    assert.equal(a.ok, true);
    assert.equal(b.ok, false);
  });

  it('удаляет комнату и историю при опустошении', () => {
    const rm = new RoomManager();
    rm.join('r', 's1', 'Alice');
    rm.getRoom('r')?.pushMessage({
      id: 'm1',
      kind: 'user',
      authorName: 'Alice',
      text: 'hi',
      ts: 1,
    });
    assert.equal(rm.leave('r', 's1'), undefined);
    assert.equal(rm.getRoom('r'), undefined);
    assert.equal(rm.roomCount, 0);
  });

  it('повторный вход по тому же id создаёт новую пустую комнату', () => {
    const rm = new RoomManager();
    rm.join('r', 's1', 'Alice');
    rm.leave('r', 's1');
    rm.join('r', 's2', 'Bob');
    assert.equal(rm.getRoom('r')?.size, 1);
    assert.equal(rm.getRoom('r')?.messages.length, 0);
  });

  it('история доступна позднему участнику', () => {
    const rm = new RoomManager();
    rm.join('r', 's1', 'Alice');
    rm.getRoom('r')?.pushMessage({
      id: 'm1',
      kind: 'user',
      authorName: 'Alice',
      text: 'привет',
      ts: 1,
    });
    rm.join('r', 's2', 'Bob'); // поздний вход
    assert.equal(rm.getRoom('r')?.messages.length, 1);
    assert.equal(rm.getRoom('r')?.messages[0]?.text, 'привет');
  });
});
