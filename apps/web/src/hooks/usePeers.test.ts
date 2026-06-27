import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ParticipantInfo } from '@video-chat-room/shared';

import { peersReducer } from './usePeers';

const alice: ParticipantInfo = { id: 's1', name: 'Alice', micEnabled: true, cameraEnabled: true };
const bob: ParticipantInfo = { id: 's2', name: 'Bob', micEnabled: true, cameraEnabled: true };

describe('peersReducer', () => {
  it('reset формирует состав из начального списка', () => {
    const s = peersReducer({}, { type: 'reset', participants: [alice, bob] });
    assert.deepEqual(Object.keys(s), ['s1', 's2']);
    assert.equal(s.s1?.name, 'Alice');
  });

  it('joined добавляет участника', () => {
    const s = peersReducer({}, { type: 'joined', participant: alice });
    assert.equal(s.s1?.name, 'Alice');
    assert.equal(s.s1?.stream, null);
  });

  it('left удаляет участника', () => {
    const start = peersReducer({}, { type: 'reset', participants: [alice, bob] });
    const s = peersReducer(start, { type: 'left', id: 's1' });
    assert.deepEqual(Object.keys(s), ['s2']);
  });

  it('media обновляет флаги существующего и игнорирует неизвестного', () => {
    const start = peersReducer({}, { type: 'joined', participant: alice });
    const s = peersReducer(start, {
      type: 'media',
      id: 's1',
      micEnabled: false,
      cameraEnabled: true,
    });
    assert.equal(s.s1?.micEnabled, false);

    const unchanged = peersReducer(start, {
      type: 'media',
      id: 'ghost',
      micEnabled: false,
      cameraEnabled: false,
    });
    assert.equal(unchanged, start); // no-op для неизвестного id
  });

  it('stream привязывает поток к участнику и игнорирует неизвестного', () => {
    const start = peersReducer({}, { type: 'joined', participant: alice });
    const fakeStream = {} as unknown as MediaStream;
    const s = peersReducer(start, { type: 'stream', id: 's1', stream: fakeStream });
    assert.equal(s.s1?.stream, fakeStream);

    const unchanged = peersReducer(start, { type: 'stream', id: 'ghost', stream: fakeStream });
    assert.equal(unchanged, start);
  });
});
