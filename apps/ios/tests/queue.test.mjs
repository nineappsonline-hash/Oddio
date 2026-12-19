import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareQueue } from '../www/queue.mjs';

test('retains shelf order and first occurrence with repeated IDs', () => {
  const source = [
    { id: 'a', title: 'first' },
    { id: 'b' },
    { id: 'a', title: 'last' },
    { id: 'c' },
  ];
  const queue = prepareQueue({ id: 'b' }, source);
  assert.deepEqual(
    queue.tracks.map((t) => t.id),
    ['a', 'b', 'c'],
  );
  assert.equal(queue.tracks[0].title, 'first');
  assert.equal(queue.startId, 'b');
});
test('inserts standalone selected track without removing shelf contents', () => {
  const queue = prepareQueue({ id: 'new', title: 'Selected' }, [
    { id: 'a' },
    { id: 'b' },
  ]);
  assert.deepEqual(
    queue.tracks.map((t) => t.id),
    ['new', 'a', 'b'],
  );
});
test('keeps selected track inside bounded 100-track window', () => {
  const all = Array.from({ length: 245 }, (_, i) => ({ id: 'track-' + i }));
  for (const chosen of [0, 65, 120, 240, 244]) {
    const queue = prepareQueue(all[chosen], all);
    assert.equal(queue.tracks.length, 100);
    assert.ok(queue.tracks.some((t) => t.id === all[chosen].id));
    assert.equal(new Set(queue.tracks.map((t) => t.id)).size, 100);
  }
});
test('rejects invalid selection and ignores malformed shelf entries', () => {
  assert.throws(() => prepareQueue(null, []), /Invalid track/);
  assert.throws(() => prepareQueue({ id: '' }, []), /Invalid track/);
  const queue = prepareQueue({ id: 'chosen' }, [
    { id: 'a' },
    null,
    { id: 42 },
    { id: '' },
    { id: 'chosen' },
  ]);
  assert.deepEqual(
    queue.tracks.map((t) => t.id),
    ['a', 'chosen'],
  );
});
