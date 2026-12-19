import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planStorageCandidate } from './deletion-storage-policy.mts';
const owner = '76000000-0000-4000-8000-000000000001';
const other = '76000000-0000-4000-8000-000000000002';
const track = '76000000-0000-4000-8000-000000000011';
test('only exact catalog ownership is eligible for review', () => {
  const e = {
    kind: 'original' as const,
    ownerId: owner,
    trackId: track,
    key: `incoming/${owner}/${track}`,
  };
  assert.equal(planStorageCandidate(owner, e, false)?.bucket, 'ai-music-originals');
  assert.equal(planStorageCandidate(owner, e, false)?.deletionAuthorized, false);
  assert.equal(planStorageCandidate(other, e, false), null);
  assert.equal(planStorageCandidate(owner, e, true), null);
  assert.equal(
    planStorageCandidate(owner, { ...e, key: `incoming/${other}/${track}` }, false),
    null,
  );
});
test('renditions reject ambiguous or foreign paths', () => {
  const e = {
    kind: 'rendition' as const,
    ownerId: owner,
    trackId: track,
    key: `${track}/stream.mp3`,
  };
  assert.equal(planStorageCandidate(owner, e, false)?.bucket, 'ai-music-streaming');
  for (const key of [
    `${track}/../x.mp3`,
    `${other}/x.mp3`,
    `${track}/%2e%2e/x.mp3`,
    'https://example.com/a.mp3',
  ])
    assert.equal(planStorageCandidate(owner, { ...e, key }, false), null);
});
test('artwork route expands known extensions without granting deletion', () => {
  const e = {
    kind: 'track-artwork' as const,
    ownerId: owner,
    trackId: track,
    key: `/api/studio/tracks/${track}/artwork`,
  };
  const result = planStorageCandidate(owner, e, false);
  assert.equal(result?.bucket, 'track-artwork');
  assert.equal(result?.objectKeys.length, 4);
  assert.equal(result?.deletionAuthorized, false);
  assert.equal(planStorageCandidate(owner, { ...e, key: e.key + '?x=1' }, false), null);
});
test('podcast requires exact episode identifier', () => {
  const e = {
    kind: 'podcast' as const,
    ownerId: owner,
    episodeId: track,
    key: `podcasts/${track}.mp3`,
  };
  assert.equal(planStorageCandidate(owner, e, false)?.bucket, 'ai-music-streaming');
  assert.equal(
    planStorageCandidate(owner, { ...e, key: `podcasts/${other}.mp3` }, false),
    null,
  );
});
