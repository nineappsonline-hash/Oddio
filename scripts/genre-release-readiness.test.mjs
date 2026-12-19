import test from 'node:test';
import assert from 'node:assert/strict';
import { wilsonLower, checkGenreReadiness } from './genre-release-readiness.mjs';
test('small perfect sample does not prove model is ready', () => {
  assert.ok(wilsonLower(4, 4) < 0.65);
  const train = [{ id: 'tr-a', artist: 'a', genre: 'Hip-Hop' }];
  const holdout = [{ id: 'te-b', artist: 'b', genre: 'Hip-Hop' }];
  const result = checkGenreReadiness({
    training: train,
    holdout,
    predictions: [{ id: 'te-b', predicted: 'Hip-Hop' }],
    rightsVerified: true,
    modelRightsVerified: true,
  });
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.some((x) => x.includes('Too few independent')));
});
test('artist leakage blocks release even with correct tags', () => {
  const result = checkGenreReadiness({
    training: [{ id: 'a', artist: 'same', genre: 'Rock' }],
    holdout: [{ id: 'b', artist: 'same', genre: 'Rock' }],
    predictions: [{ id: 'b', predicted: 'Rock' }],
    rightsVerified: true,
    modelRightsVerified: true,
  });
  assert.ok(result.reasons.some((x) => x.includes('leakage')));
});
test('recording rights and checkpoint provenance required', () => {
  const result = checkGenreReadiness({
    training: [],
    holdout: [],
    predictions: [],
    rightsVerified: false,
    modelRightsVerified: false,
  });
  assert.ok(result.reasons.some((x) => x.includes('rights')));
});
test('reject missing or unaligned predictions', () => {
  const result = checkGenreReadiness({
    training: [],
    holdout: [{ id: 'x', artist: 'y', genre: 'Pop' }],
    predictions: [],
  });
  assert.ok(result.reasons.some((x) => x.includes('aligned')));
});
