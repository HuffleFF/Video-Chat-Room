import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

import { io as connectClient } from 'socket.io-client';

import { createAppServer } from '../app.js';

/**
 * Интеграционные тесты сигналинга на реальном socket.io-client против поднятого
 * сервера (эфемерный порт). Покрывают join/лимит/чат/media-state/выход (TDD §11, §6).
 */
describe('Socket.io integration', () => {
  let httpServer;
  let url = '';
  const clients = [];

  const connect = () => {
    const s = connectClient(url, { transports: ['websocket'], forceNew: true });
    clients.push(s);
    return s;
  };
  const waitConnect = (s) => new Promise((res) => s.on('connect', res));
  const join = (s, roomId, displayName) =>
    new Promise((res) => s.emit('join-room', { roomId, displayName }, res));
  const once = (s, ev) => new Promise((res) => s.once(ev, res));

  before(async () => {
    ({ httpServer } = createAppServer());
    await new Promise((res) => httpServer.listen(0, res));
    const { port } = httpServer.address() as AddressInfo;
    url = `http://localhost:${port}`;
  });

  after(async () => {
    for (const s of clients) s.close();
    await new Promise((res) => httpServer.close(res));
  });

  it('join → ack с участниками и пустой историей', async () => {
    const a = connect();
    await waitConnect(a);
    const ack = await join(a, 'r1', 'Alice');
    assert.equal(ack.ok, true);
    assert.equal(ack.participants.length, 1);
    assert.equal(ack.participants[0].name, 'Alice');
    assert.deepEqual(ack.messages, []);
  });

  it('вход второго → первый получает user-joined и system-message', async () => {
    const a = connect();
    await waitConnect(a);
    await join(a, 'r2', 'Alice');

    const joined = once(a, 'user-joined');
    const system = once(a, 'system-message');
    const b = connect();
    await waitConnect(b);
    const ackB = await join(b, 'r2', 'Bob');

    assert.equal(ackB.participants.length, 2);
    assert.equal((await joined).name, 'Bob');
    assert.match((await system).text, /присоединил/);
  });

  it('5-й участник отклоняется ROOM_FULL', async () => {
    const sockets = Array.from({ length: 4 }, () => connect());
    await Promise.all(sockets.map(waitConnect));
    await Promise.all(sockets.map((s, i) => join(s, 'full', `U${i}`)));

    const fifth = connect();
    await waitConnect(fifth);
    const ack = await join(fifth, 'full', 'Eve');
    assert.equal(ack.ok, false);
    assert.equal(ack.reason, 'ROOM_FULL');
  });

  it('гонка двоих за последний слот → один проходит, другой ROOM_FULL', async () => {
    const base = Array.from({ length: 3 }, () => connect());
    await Promise.all(base.map(waitConnect));
    await Promise.all(base.map((s, i) => join(s, 'race', `U${i}`)));

    const x = connect();
    const y = connect();
    await Promise.all([waitConnect(x), waitConnect(y)]);
    const [ax, ay] = await Promise.all([join(x, 'race', 'X'), join(y, 'race', 'Y')]);
    const oks = [ax.ok, ay.ok].filter(Boolean).length;
    const fulls = [ax, ay].filter((a) => !a.ok && a.reason === 'ROOM_FULL').length;
    assert.equal(oks, 1);
    assert.equal(fulls, 1);
  });

  it('chat-message: broadcast всем + trim', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitConnect(a), waitConnect(b)]);
    await join(a, 'chat', 'Alice');
    await join(b, 'chat', 'Bob');

    const aGot = once(a, 'chat-message');
    const bGot = once(b, 'chat-message');
    b.emit('chat-message', { text: '  привет  ' });
    const [ca, cb] = await Promise.all([aGot, bGot]);
    assert.equal(ca.authorName, 'Bob');
    assert.equal(ca.authorId, b.id); // authorId = socketId отправителя
    assert.equal(ca.text, 'привет');
    assert.equal(cb.text, 'привет');
  });

  it('chat-message: одинаковые ники → разные authorId в payload', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitConnect(a), waitConnect(b)]);
    await join(a, 'dup', 'Иван');
    await join(b, 'dup', 'Иван');

    const aGotB = once(a, 'chat-message');
    b.emit('chat-message', { text: 'я второй Иван' });
    const fromB = await aGotB;
    assert.equal(fromB.authorName, 'Иван');
    assert.equal(fromB.authorId, b.id);
    assert.notEqual(fromB.authorId, a.id); // различает тёзок
  });

  it('request-quality: relay адресно с подстановкой from', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitConnect(a), waitConnect(b)]);
    await join(a, 'q', 'Alice');
    await join(b, 'q', 'Bob');

    // B просит A слать ему видео в низком тире — A должен получить {from:B, tier}.
    const aGot = once(a, 'request-quality');
    b.emit('request-quality', { to: a.id, tier: 'low' });
    const req = await aGot;
    assert.equal(req.from, b.id);
    assert.equal(req.tier, 'low');
  });

  it('media-state: рассылается остальным', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitConnect(a), waitConnect(b)]);
    await join(a, 'media', 'Alice');
    const ackB = await join(b, 'media', 'Bob');

    const aGot = once(a, 'media-state');
    b.emit('media-state', { micEnabled: false, cameraEnabled: true });
    const media = await aGot;
    assert.equal(media.id, ackB.selfId);
    assert.equal(media.micEnabled, false);
  });

  it('disconnect → user-left + system; комната удаляется при опустошении', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitConnect(a), waitConnect(b)]);
    await join(a, 'leave', 'Alice');

    // Сначала дождёмся системного сообщения о ВХОДе Bob, чтобы не спутать с выходом.
    const joinSys = once(a, 'system-message');
    const ackB = await join(b, 'leave', 'Bob');
    await joinSys;

    const left = once(a, 'user-left');
    const sys = once(a, 'system-message');
    b.close();
    assert.equal((await left).id, ackB.selfId);
    assert.match((await sys).text, /покинул/);

    // Все вышли → новая комната по тому же id без истории.
    a.close();
    await new Promise((res) => setTimeout(res, 50));
    const c = connect();
    await waitConnect(c);
    const ackC = await join(c, 'leave', 'Carol');
    assert.equal(ackC.participants.length, 1);
    assert.deepEqual(ackC.messages, []);
  });
});
