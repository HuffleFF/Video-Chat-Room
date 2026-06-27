import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { makeParticipant, toParticipantInfo } from './participant.js';
import { Room } from './room.js';

describe('Room', () => {
  it('добавляет, находит, перечисляет и удаляет участников', () => {
    const room = new Room('r');
    assert.equal(room.isEmpty(), true);

    room.add(makeParticipant('s1', 'Alice'));
    room.add(makeParticipant('s2', 'Bob'));
    assert.equal(room.size, 2);
    assert.equal(room.get('s1')?.displayName, 'Alice');
    assert.deepEqual(
      room.list().map((p) => p.socketId),
      ['s1', 's2'],
    );

    assert.equal(room.remove('s1'), true);
    assert.equal(room.remove('s1'), false);
    assert.equal(room.size, 1);
    assert.equal(room.isEmpty(), false);
  });

  it('копит историю сообщений', () => {
    const room = new Room('r');
    room.pushMessage({ id: 'm1', kind: 'system', text: 'Alice присоединился', ts: 1 });
    room.pushMessage({ id: 'm2', kind: 'user', authorName: 'Alice', text: 'hi', ts: 2 });
    assert.equal(room.messages.length, 2);
    assert.equal(room.messages[1]?.text, 'hi');
  });
});

describe('makeParticipant / toParticipantInfo', () => {
  it('создаёт участника с включёнными медиа по умолчанию', () => {
    const p = makeParticipant('s1', 'Alice');
    assert.equal(p.socketId, 's1');
    assert.equal(p.displayName, 'Alice');
    assert.equal(p.micEnabled, true);
    assert.equal(p.cameraEnabled, true);
    assert.equal(typeof p.joinedAt, 'number');
  });

  it('toParticipantInfo маппит socketId → id (для отправки клиентам)', () => {
    const p = makeParticipant('sock-1', 'Bob');
    p.micEnabled = false;
    assert.deepEqual(toParticipantInfo(p), {
      id: 'sock-1',
      name: 'Bob',
      micEnabled: false,
      cameraEnabled: true,
    });
  });
});
