import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runFixtureCleanup } from './deletion-fixture-adapter.mts';
const now = Date.parse('2026-12-01T00:00:00Z');
const base = {
  id: 'fixture-task',
  lease_token: 'fixture-lease',
  lease_until: new Date(now + 120000).toISOString(),
  status: 'processing',
  provider: 'r2',
  bucket: 'oddio-deletion-fixture',
  object_key: 'fixture/private.png',
};
function fixture(
  status: number,
  patch: Partial<typeof base> = {},
  accepted = true,
  network = false,
) {
  const calls: string[] = [],
    results: unknown[][] = [];
  const adapter = async (bucket: string, key: string) => {
    calls.push(bucket + '/' + key);
    if (network) throw Error('offline');
    return { status };
  };
  const task = { ...base, ...patch };
  return {
    calls,
    results,
    run: () =>
      runFixtureCleanup(
        {
          claim: async () => task,
          finish: async (...args) => {
            results.push(args);
            return accepted;
          },
        },
        { r2: adapter, supabase: adapter },
        now,
      ),
  };
}
test('R2 and Supabase fixture completion, including already absent object', async () => {
  for (const provider of ['r2', 'supabase'])
    for (const status of [200, 204, 404]) {
      const f = fixture(status, { provider });
      assert.equal(await f.run(), 'completed');
      assert.equal(f.calls.length, 1);
      assert.deepEqual(f.results[0], [base.id, base.lease_token, true, false]);
    }
});
test('transient response and network failure are retried', async () => {
  for (const status of [408, 429, 500, 502, 503, 504]) {
    const f = fixture(status);
    assert.equal(await f.run(), 'retry');
    assert.deepEqual(f.results[0], [base.id, base.lease_token, false, true]);
  }
  assert.equal(await fixture(0, {}, true, true).run(), 'retry');
});
test('unauthorized response stops retrying', async () => {
  const f = fixture(403);
  assert.equal(await f.run(), 'failed');
  assert.deepEqual(f.results[0], [base.id, base.lease_token, false, false]);
});
test('wrong bucket, path, expired lease and shared task never reach adapter', async () => {
  for (const patch of [
    { bucket: 'ai-music-originals' },
    { object_key: 'fixture/../file.png' },
    { object_key: 'https://example.com/file.png' },
    { lease_until: new Date(now).toISOString() },
    { status: 'shared' },
    { provider: 'unknown' },
  ]) {
    const f = fixture(204, patch);
    assert.equal(await f.run(), 'blocked');
    assert.equal(f.calls.length, 0);
  }
});
test('old completion is rejected', async () => {
  assert.equal(await fixture(204, {}, false).run(), 'stale');
});
