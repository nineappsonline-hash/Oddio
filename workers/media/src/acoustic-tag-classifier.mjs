import { validAudioDescriptor } from './audio-descriptor.mjs';

/**
 * K-nearest neighbors on acoustic characteristics rather than fingerprints.
 * Genre and mood are candidate labels, never a publishing decision.
 * The model is fail-closed unless evaluated on held-out, artist-disjoint data.
 */
const WEIGHTS = [1.0, 0.7, 0.5, 1.1, 1.1, 1.0, 1.0, 0.8, 0.8, 0.6, 0.8, 0.7, 0.4, 0.5];
const SOURCE = 'artist-reviewed-acoustic-model-v2';
const slug = (s) => typeof s === 'string' && /^[a-z0-9-]{2,64}$/.test(s);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const uniq = (arr) => [...new Set(arr)];

export function validateAcousticRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Empty training set');
  const ids = new Set();
  for (const row of rows) {
    if (
      !row ||
      !slug(row.genreSlug) ||
      !Array.isArray(row.moodSlugs) ||
      row.moodSlugs.length > 5 ||
      row.moodSlugs.some((m) => !slug(m)) ||
      !validAudioDescriptor(row.descriptor) ||
      typeof row.id !== 'string' ||
      row.id.length < 1 ||
      typeof row.artistId !== 'string' ||
      row.artistId.length < 3 ||
      row.consent !== true ||
      row.artistReviewed !== true ||
      !['original_creator', 'licensed_for_training'].includes(row.rightsBasis) ||
      row.consentScope !== 'local_audio_feature_training' ||
      typeof row.consentRef !== 'string' ||
      row.consentRef.trim().length < 8 ||
      typeof row.consentedAt !== 'string' ||
      !Number.isFinite(Date.parse(row.consentedAt)) ||
      new Date(row.consentedAt).getTime() > Date.now()
    )
      throw Error('Missing signed rights/consent, artist labels, or acoustic descriptor');
    if (ids.has(row.id)) throw Error('Duplicate track ID');
    ids.add(row.id);
  }
  return rows;
}
function distance(a, b) {
  let total = 0,
    weights = 0;
  for (let i = 0; i < WEIGHTS.length; i++) {
    const delta = a.values[i] - b.values[i];
    total += WEIGHTS[i] * delta * delta;
    weights += WEIGHTS[i];
  }
  return Math.sqrt(total / weights);
}
function nearest(descriptor, examples, excludeArtist = null) {
  const ranked = examples
    .filter((row) => row.artistId !== excludeArtist)
    .map((row) => ({ ...row, distance: distance(descriptor, row.descriptor) }))
    .sort((a, b) => a.distance - b.distance);
  // A single artist's near-duplicate tracks must not constitute
  // independent consensus. Use only the closest track per artist.
  const seenArtists = new Set();
  const diverse = [];
  for (const row of ranked) {
    if (seenArtists.has(row.artistId)) continue;
    seenArtists.add(row.artistId);
    diverse.push(row);
    if (diverse.length === 7) break;
  }
  return diverse;
}
export function predictAcousticTags(descriptor, model, { excludeArtist = null } = {}) {
  if (
    !validAudioDescriptor(descriptor) ||
    model?.schemaVersion !== 2 ||
    !Array.isArray(model.examples) ||
    model.examples.length < 12
  )
    return null;
  const nearby = nearest(descriptor, model.examples, excludeArtist);
  if (nearby.length < 5 || new Set(nearby.map((x) => x.artistId)).size < 4) return null;
  // Reject music far from all exemplars; genre is not deducible from tempo.
  if (nearby[0].distance > 0.24 || nearby[4].distance > 0.35) return null;
  const votes = new Map();
  for (const row of nearby) {
    const weight = 1 / Math.max(0.04, row.distance);
    const item = votes.get(row.genreSlug) ?? {
      weight: 0,
      artists: new Set(),
      examples: [],
    };
    item.weight += weight;
    item.artists.add(row.artistId);
    item.examples.push(row);
    votes.set(row.genreSlug, item);
  }
  const ordered = [...votes.entries()].sort((a, b) => b[1].weight - a[1].weight);
  const [genre, best] = ordered[0] ?? [];
  const total = nearby.reduce((n, r) => n + 1 / Math.max(0.04, r.distance), 0);
  const voteShare = best?.weight / total || 0;
  if (
    !best ||
    best.artists.size < 3 ||
    best.examples.length < 4 ||
    voteShare < 0.72 ||
    (ordered[1] && best.weight < ordered[1][1].weight * 2)
  )
    return null;
  const moods = [];
  const moodVotes = new Map();
  for (const row of best.examples)
    for (const mood of row.moodSlugs) {
      const value = moodVotes.get(mood) ?? { weight: 0, artists: new Set() };
      value.weight += 1 / Math.max(0.04, row.distance);
      value.artists.add(row.artistId);
      moodVotes.set(mood, value);
    }
  for (const [mood, m] of [...moodVotes].sort((a, b) => b[1].weight - a[1].weight)) {
    if (m.artists.size >= 3 && m.weight / best.weight >= 0.7) moods.push(mood);
    if (moods.length >= 3) break;
  }
  // Confidence is an UNCALIBRATED vote share, not a model probability.
  return {
    source: SOURCE,
    genreSlug: genre,
    moodSlugs: moods,
    confidence: Math.round(Math.min(0.99, voteShare) * 100) / 100,
    evidenceCount: best.examples.length,
  };
}
export function trainAcousticModel(rows) {
  validateAcousticRows(rows);
  const labels = uniq(rows.map((x) => x.genreSlug));
  if (labels.length < 2) throw Error('Need at least two different genres');
  for (const label of labels) {
    const group = rows.filter((x) => x.genreSlug === label);
    if (group.length < 8 || new Set(group.map((x) => x.artistId)).size < 5)
      throw Error('Every genre needs eight reviewed tracks from five artists');
  }
  const examples = rows.map((x) => ({
    id: x.id,
    artistId: x.artistId,
    genreSlug: x.genreSlug,
    moodSlugs: uniq(x.moodSlugs),
    descriptor: x.descriptor,
  }));
  const model = { schemaVersion: 2, source: SOURCE, examples, labels };
  // Leave-one-artist-out is an early diagnostic, not permission to deploy.
  let covered = 0,
    correct = 0;
  for (const row of examples) {
    const result = predictAcousticTags(row.descriptor, model, {
      excludeArtist: row.artistId,
    });
    if (result) {
      covered++;
      if (result.genreSlug === row.genreSlug) correct++;
    }
  }
  return {
    ...model,
    trainingDiagnostics: {
      covered,
      tracks: examples.length,
      coverage: covered / examples.length,
      precision: covered ? correct / covered : 0,
    },
  };
}
export function evaluateAcousticHoldout(model, rows) {
  validateAcousticRows(rows);
  if (model?.schemaVersion !== 2 || !Array.isArray(model.examples))
    throw Error('Invalid model');
  const trainingIds = new Set(model.examples.map((x) => x.id));
  const trainingArtists = new Set(model.examples.map((x) => x.artistId));
  if (rows.some((x) => trainingIds.has(x.id) || trainingArtists.has(x.artistId)))
    throw Error('Leakage: holdout must contain independent artists and tracks');
  const genreLabels = new Set(model.labels);
  if (
    [...new Set(rows.map((x) => x.genreSlug))].some((g) => !genreLabels.has(g)) ||
    genreLabels.size !== new Set(rows.map((x) => x.genreSlug)).size
  )
    throw Error('Holdout must test every trained genre');
  const perGenre = new Map(
    [...genreLabels].map((g) => [g, { total: 0, correct: 0, artists: new Set() }]),
  );
  let correct = 0,
    covered = 0,
    tp = 0,
    fp = 0,
    fn = 0;
  for (const row of rows) {
    const group = perGenre.get(row.genreSlug);
    group.total++;
    group.artists.add(row.artistId);
    const proposed = predictAcousticTags(row.descriptor, model);
    if (!proposed) {
      fn += row.moodSlugs.length;
      continue;
    }
    covered++;
    if (proposed.genreSlug === row.genreSlug) {
      correct++;
      group.correct++;
    }
    const actual = new Set(row.moodSlugs),
      guessed = new Set(proposed.moodSlugs);
    for (const m of guessed) {
      if (actual.has(m)) tp++;
      else fp++;
    }
    for (const m of actual) if (!guessed.has(m)) fn++;
  }
  if ([...perGenre.values()].some((s) => s.total < 4 || s.artists.size < 4))
    throw Error('Holdout needs 4 tracks from 4 new artists for each genre');
  const coverage = covered / rows.length,
    precision = covered ? correct / covered : 0;
  const recall =
    [...perGenre.values()].reduce((n, s) => n + s.correct / s.total, 0) / perGenre.size;
  const moodPrecision = tp + fp ? tp / (tp + fp) : 0;
  const moodRecall = tp + fn ? tp / (tp + fn) : 0;
  const passed =
    coverage >= 0.65 &&
    precision >= 0.8 &&
    recall >= 0.7 &&
    moodPrecision >= 0.7 &&
    moodRecall >= 0.6 &&
    [...perGenre.values()].every((s) => s.correct / s.total >= 0.5);
  return {
    passed,
    metrics: {
      coverage,
      precision,
      macroRecall: recall,
      moodPrecision,
      moodRecall,
      tracks: rows.length,
      covered,
      perGenre: Object.fromEntries(
        [...perGenre].map(([k, v]) => [
          k,
          { recall: v.correct / v.total, total: v.total },
        ]),
      ),
    },
  };
}
export function suggestAcousticTags(descriptor, model) {
  const approval = model?.heldoutValidation;
  if (
    !approval?.passed ||
    !approval?.metrics ||
    approval.metrics.coverage < 0.65 ||
    approval.metrics.precision < 0.8 ||
    approval.metrics.macroRecall < 0.7 ||
    approval.metrics.moodPrecision < 0.7 ||
    approval.metrics.moodRecall < 0.6
  )
    return null;
  return predictAcousticTags(descriptor, model);
}
