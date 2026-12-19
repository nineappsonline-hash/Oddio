import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowTrackFailure } from '../www/player-events.mjs';

test('reports a failure for the currently active track', () => {
  assert.equal(
    shouldShowTrackFailure({ id: 'song-b', message: 'Unavailable' }, 'song-b'),
    true,
  );
});
test('ignores an old track failure after advancing to another song', () => {
  assert.equal(
    shouldShowTrackFailure({ id: 'song-a', message: 'Unavailable' }, 'song-b'),
    false,
  );
});
test('does not show uncorrelated errors on an empty or reset player', () => {
  for (const event of [
    undefined,
    null,
    {},
    { id: null },
    { id: '' },
    { id: 123 },
    { message: 'Failed' },
  ]) {
    assert.equal(shouldShowTrackFailure(event, 'song-b'), false);
  }
  assert.equal(shouldShowTrackFailure({ id: 'song-a' }, ''), false);
});
