import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequestCoordinator } from '../www/inflight.mjs';
test('concurrent reads share only an active request', async () => {
  const c = createRequestCoordinator();
  let calls = 0;
  const f = () => ++calls;
  const a = c.read('/api/home', f),
    b = c.read('/api/home', f);
  assert.equal(a, b);
  assert.equal(await a, 1);
  assert.equal(await c.read('/api/home', f), 2);
});
test('invalidation never reuses prior session request', async () => {
  const c = createRequestCoordinator();
  let release;
  const a = c.read(
    'session',
    () =>
      new Promise((r) => {
        release = r;
      }),
  );
  await Promise.resolve();
  c.invalidate();
  const b = c.read('session', () => 'new');
  assert.equal(await b, 'new');
  release('old');
  assert.equal(await a, 'old');
});
test('failed requests can be retried', async () => {
  const c = createRequestCoordinator();
  await assert.rejects(
    c.read('home', () => {
      throw Error('offline');
    }),
  );
  assert.equal(await c.read('home', () => 42), 42);
});
