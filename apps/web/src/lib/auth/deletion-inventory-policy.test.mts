import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDeletionInventory,
  classifyDeletion,
} from './deletion-inventory-policy.mts';

const requestId = '11111111-1111-4111-8111-111111111111';
const artistId = '22222222-2222-4222-8222-222222222222';
function fixture() {
  return {
    requestId,
    artistIds: [],
    trackIds: [],
    showIds: [],
    audioAssets: [],
    episodes: [],
    artworkAssets: [],
    staffReviewCount: 0,
    staffRoleCount: 0,
  };
}
test('listener-only inventory never grants deletion permission', () => {
  const state = classifyDeletion(parseDeletionInventory(fixture(), requestId));
  assert.equal(state.ready, false);
  assert.deepEqual(state.blockers, ['deletion-executor-not-approved']);
});
test('creator ownership and shared media remain blocked', () => {
  const inventory = {
    ...fixture(),
    artistIds: [artistId],
    audioAssets: [
      { id: artistId, kind: 'original', shared: true, object_key: 'incoming/example' },
    ],
  };
  const state = classifyDeletion(parseDeletionInventory(inventory, requestId));
  assert.equal(state.ready, false);
  assert.ok(state.blockers.includes('creator-content-ownership'));
  assert.ok(state.blockers.includes('shared-media'));
  assert.ok(state.blockers.includes('media-cleanup-not-implemented'));
});
test('missing arrays, negative counters and mismatched requests fail closed', () => {
  const missing = fixture();
  delete missing.episodes;
  assert.throws(() => parseDeletionInventory(missing, requestId));
  assert.throws(() =>
    parseDeletionInventory({ ...fixture(), staffReviewCount: -1 }, requestId),
  );
  assert.throws(() => parseDeletionInventory(fixture(), artistId));
  assert.throws(() =>
    parseDeletionInventory({ ...fixture(), trackIds: ['not-a-uuid'] }, requestId),
  );
  assert.throws(() =>
    parseDeletionInventory({ ...fixture(), unexpected: true }, requestId),
  );
});
test('artwork and episodes are not silently treated as disposable', () => {
  const state = classifyDeletion(
    parseDeletionInventory(
      {
        ...fixture(),
        episodes: [
          { id: artistId, shared: false, audio_object_key: 'podcasts/example.mp3' },
        ],
        artworkAssets: [{ id: artistId, objectKey: 'cover.png' }],
      },
      requestId,
    ),
  );
  assert.ok(state.blockers.includes('artwork-storage-ownership'));
  assert.ok(state.blockers.includes('media-cleanup-not-implemented'));
});

test('missing shared-media evidence is rejected (never implicitly unshared)', () => {
  const validAudio = {
    id: artistId,
    kind: 'original',
    object_key: 'incoming/example',
    shared: false,
  };
  const validEpisode = { id: artistId, audio_object_key: null, shared: false };
  assert.doesNotThrow(() =>
    parseDeletionInventory(
      { ...fixture(), audioAssets: [validAudio], episodes: [validEpisode] },
      requestId,
    ),
  );
  const { shared: ignoredAudio, ...unknownAudio } = validAudio;
  const { shared: ignoredEpisode, ...unknownEpisode } = validEpisode;
  assert.throws(() =>
    parseDeletionInventory({ ...fixture(), audioAssets: [unknownAudio] }, requestId),
  );
  assert.throws(() =>
    parseDeletionInventory({ ...fixture(), episodes: [unknownEpisode] }, requestId),
  );
  assert.throws(() =>
    parseDeletionInventory(
      { ...fixture(), audioAssets: [{ ...validAudio, shared: 'false' }] },
      requestId,
    ),
  );
  assert.throws(() =>
    parseDeletionInventory(
      { ...fixture(), audioAssets: [{ ...validAudio, object_key: '' }] },
      requestId,
    ),
  );
});
