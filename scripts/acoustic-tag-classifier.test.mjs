import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractAudioDescriptor,
  validAudioDescriptor,
} from '../workers/media/src/audio-descriptor.mjs';
import {
  trainAcousticModel,
  evaluateAcousticHoldout,
  predictAcousticTags,
  suggestAcousticTags,
} from '../workers/media/src/acoustic-tag-classifier.mjs';

const V = 14;
const descriptor = (value, variation = 0) => ({
  version: 2,
  sampleRate: 11025,
  analyzedSeconds: 40,
  values: Array.from({ length: V }, (_, i) =>
    Math.min(1, Math.max(0, value + variation * ((i % 3) - 1))),
  ),
});
function row(genre, n, holdout = false) {
  const low = genre === 'ambient';
  return {
    id: (holdout ? 'test' : 'train') + '-' + genre + '-' + n,
    artistId: (holdout ? 'holdout' : 'training') + '-artist-' + genre + '-' + n,
    genreSlug: genre,
    moodSlugs: low ? ['calm', 'relaxed'] : ['energetic', 'upbeat'],
    consent: true,
    artistReviewed: true,
    rightsBasis: 'original_creator',
    consentScope: 'local_audio_feature_training',
    consentRef: 'permission-record-' + genre + '-' + n,
    consentedAt: '2026-11-01T00:00:00Z',
    descriptor: descriptor(low ? 0.18 : 0.82, (n % 4) * 0.003),
  };
}
const rows = [
  ...Array.from({ length: 8 }, (_, i) => row('ambient', i)),
  ...Array.from({ length: 8 }, (_, i) => row('electronic', i)),
];
const heldout = [
  ...Array.from({ length: 4 }, (_, i) => row('ambient', i, true)),
  ...Array.from({ length: 4 }, (_, i) => row('electronic', i, true)),
];

test('acoustic descriptor extracts finite, bounded sonic features from PCM', () => {
  const rate = 11025,
    count = rate * 10,
    pcm = Buffer.alloc(count * 2);
  for (let i = 0; i < count; i++)
    pcm.writeInt16LE(Math.round(7500 * Math.sin((2 * Math.PI * 220 * i) / rate)), i * 2);
  const result = extractAudioDescriptor(pcm, rate, {
    tempoBpm: 100,
    tempoConfidence: 0.35,
  });
  assert.equal(result.version, 2);
  assert.equal(result.values.length, V);
  assert.ok(validAudioDescriptor(result));
  assert.ok(result.values[3] > 0 || result.values[4] > 0);
});
test('silence and too-short clips return no acoustic features', () => {
  assert.equal(extractAudioDescriptor(Buffer.alloc(11025 * 2), 11025), null);
  assert.equal(extractAudioDescriptor(Buffer.alloc(11025 * 10 * 2), 11025), null);
});
test('genre and mood only suggested after separate held-out validation', () => {
  const model = trainAcousticModel(rows);
  assert.equal(suggestAcousticTags(descriptor(0.18), model), null);
  const evaluation = evaluateAcousticHoldout(model, heldout);
  assert.equal(evaluation.passed, true);
  model.heldoutValidation = evaluation;
  const result = suggestAcousticTags(descriptor(0.18), model);
  assert.equal(result?.genreSlug, 'ambient');
  assert.deepEqual(result?.moodSlugs, ['calm', 'relaxed']);
  assert.equal(result?.source, 'artist-reviewed-acoustic-model-v2');
  assert.equal(predictAcousticTags(descriptor(0.5), model), null);
});
test('training requires consent and artist-reviewed labels', () => {
  assert.throws(
    () =>
      trainAcousticModel(rows.map((r, i) => (i === 0 ? { ...r, consent: false } : r))),
    /rights\/consent/,
  );
});
test('holdout cannot repeat a training artist', () => {
  const model = trainAcousticModel(rows);
  assert.throws(() => evaluateAcousticHoldout(model, [rows[0], ...heldout]), /Leakage/);
});
test('bad heldout metrics never allow production suggestions', () => {
  const model = trainAcousticModel(rows);
  model.heldoutValidation = {
    passed: true,
    metrics: {
      coverage: 0.9,
      precision: 0.4,
      macroRecall: 0.7,
      moodPrecision: 0.8,
      moodRecall: 0.6,
    },
  };
  assert.equal(suggestAcousticTags(descriptor(0.18), model), null);
});

test('repeated tracks from one artist cannot fake independent genre consensus', () => {
  const rows = [
    ...Array.from({ length: 4 }, (_, i) => ({
      id: 'clone-' + i,
      artistId: 'same-artist',
      genreSlug: 'electronic',
      moodSlugs: [],
      descriptor: descriptor(0.201),
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      id: 'other-electronic-' + i,
      artistId: 'electronic-artist-' + i,
      genreSlug: 'electronic',
      moodSlugs: [],
      descriptor: descriptor(0.202),
    })),
    ...Array.from({ length: 7 }, (_, i) => ({
      id: 'ambient-' + i,
      artistId: 'ambient-artist-' + i,
      genreSlug: 'ambient',
      moodSlugs: [],
      descriptor: descriptor(0.211),
    })),
  ];
  const model = { schemaVersion: 2, examples: rows };
  assert.equal(predictAcousticTags(descriptor(0.2), model), null);
});
