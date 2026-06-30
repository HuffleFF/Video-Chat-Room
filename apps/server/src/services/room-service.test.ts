import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RoomManager } from '../domain/room-manager.js';
import { RoomService } from './room-service.js';

describe('RoomService', () => {
  it('join: ok → ack без сообщения о собственном входе, joined + system для остальных', () => {
    const svc = new RoomService(new RoomManager());
    const r = svc.join('r1', 's1', '  Alice  ');
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.name, 'Alice');
    assert.equal(r.ack.selfId, 's1');
    assert.equal(r.ack.participants.length, 1);
    assert.deepEqual(r.ack.messages, []); // свой вход не попадает в историю ack
    assert.equal(r.joined.name, 'Alice');
    assert.match(r.system.text, /присоединил/);
  });

  it('join: невалидное имя → INVALID_NAME', () => {
    const svc = new RoomService(new RoomManager());
    const r = svc.join('r1', 's1', '   ');
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.reason, 'INVALID_NAME');
  });

  it('join: 5-й участник → ROOM_FULL', () => {
    const svc = new RoomService(new RoomManager());
    for (let i = 0; i < 4; i++) assert.equal(svc.join('full', `s${i}`, `U${i}`).ok, true);
    const r = svc.join('full', 's5', 'Eve');
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.reason, 'ROOM_FULL');
  });

  it('leave: system о выходе пока комната жива; null когда опустела', () => {
    const svc = new RoomService(new RoomManager());
    svc.join('r', 'a', 'Alice');
    svc.join('r', 'b', 'Bob');

    const first = svc.leave('r', 'b', 'Bob');
    assert.equal(first.left.id, 'b');
    assert.match(first.system?.text ?? '', /покинул/);

    const second = svc.leave('r', 'a', 'Alice');
    assert.equal(second.system, null); // комната опустела и удалена
  });

  it('setMediaState: обновляет флаги и даёт broadcast; false вне комнаты', () => {
    const svc = new RoomService(new RoomManager());
    svc.join('r', 'a', 'Alice');

    const ok = svc.setMediaState('r', 'a', { micEnabled: false, cameraEnabled: true });
    assert.equal(ok.ok, true);
    if (!ok.ok) return;
    assert.deepEqual(ok.broadcast, { id: 'a', micEnabled: false, cameraEnabled: true });

    const bad = svc.setMediaState('r', 'ghost', { micEnabled: true, cameraEnabled: true });
    assert.equal(bad.ok, false);
  });
});
