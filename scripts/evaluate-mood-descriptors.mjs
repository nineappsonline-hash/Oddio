/**
 * Research-only mood benchmark. Never publishes a model.
 * Selects hyperparameters using generator-disjoint cross-validation
 * within the training data. Suno/Udio are final test ONLY.
 * Mood labels use aggregated HUMAN valence/arousal ratings.
 */
import fs from 'node:fs';

const DISTANCE_WEIGHTS = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [2, 1, 0.4, 0.7, 0.7, 1, 1, 0.7, 0.7, 0.7, 1, 2, 0.4, 1],
  [0.5, 1, 1, 0.5, 0.5, 0.7, 1, 1, 1, 1, 1, 2, 0.4, 0.5],
];
const asQuadrant = (v, a) =>
  (v >= 5 ? 'positive' : 'negative') + '_' + (a >= 5 ? 'energetic' : 'calm');
const sqDistance = (a, b, weights, scales) => {
  let s = 0,
    weight = 0;
  for (let i = 0; i < a.length; i++) {
    let d = (a[i] - b[i]) / scales[i];
    s += weights[i] * d * d;
    weight += weights[i];
  }
  return Math.sqrt(s / weight);
};
const quantile = (arr, p) =>
  arr[Math.min(arr.length - 1, Math.floor((arr.length - 1) * p))];
function stats(rows) {
  const cols = rows[0].descriptor.values.map((_, i) =>
    rows.map((r) => r.descriptor.values[i]).sort((a, b) => a - b),
  );
  return cols.map((col) => Math.max(0.025, quantile(col, 0.9) - quantile(col, 0.1)));
}
function predict(row, train, config, scales) {
  const nn = train
    .map((r) => ({
      r,
      d: sqDistance(row.descriptor.values, r.descriptor.values, config.weights, scales),
    }))
    .sort((a, b) => a.d - b.d)
    .slice(0, config.k);
  if (!nn.length) return { predicted: null, confidence: 0 };
  // Learn continuous human valence and arousal separately, then project
  // them onto four broad quadrants. This preserves information lost when
  // converting scores to 4 classes before training.
  let weightSum = 0,
    v = 0,
    a = 0;
  for (const { r, d } of nn) {
    const w = 1 / Math.pow(Math.max(0.07, d), config.power);
    weightSum += w;
    v += r.valence * w;
    a += r.arousal * w;
  }
  v /= weightSum;
  a /= weightSum;
  const score = Math.min(Math.abs(v - 5), Math.abs(a - 5));
  const predicted = score >= config.margin ? asQuadrant(v, a) : null;
  return { predicted, confidence: score, valence: v, arousal: a };
}
const metrics = (rows) => {
  const covered = rows.filter((x) => x.predicted !== null);
  const correct = covered.filter((x) => x.predicted === x.actual).length;
  const counts = Object.fromEntries(
    [...new Set(rows.map((x) => x.actual))].map((label) => {
      const subset = rows.filter((x) => x.actual === label);
      const hits = subset.filter((x) => x.predicted === label).length;
      return [
        label,
        { total: subset.length, correct: hits, recall: hits / subset.length },
      ];
    }),
  );
  return {
    total: rows.length,
    covered: covered.length,
    correct,
    coverage: rows.length ? covered.length / rows.length : 0,
    precisionOnCovered: covered.length ? correct / covered.length : null,
    overallAccuracy: rows.length ? correct / rows.length : 0,
    macroRecall:
      Object.values(counts).reduce((s, x) => s + x.recall, 0) /
      Object.keys(counts).length,
    perClass: counts,
  };
};
function evaluate(rows, train, config) {
  const scales = stats(train);
  return rows.map((row) => {
    const result = predict(row, train, config, scales);
    return {
      id: row.id,
      actual: row.label,
      model: row.model,
      predicted: result.predicted,
      confidence: +result.confidence.toFixed(4),
      valence: +result.valence.toFixed(3),
      arousal: +result.arousal.toFixed(3),
    };
  });
}
export function selectMoodResearchModel(training) {
  const models = [...new Set(training.map((r) => r.model))].sort();
  if (models.length < 3)
    throw Error('Need at least three generator models for cross-model validation');
  const configs = [];
  for (const weights of DISTANCE_WEIGHTS)
    for (const k of [3, 5, 9])
      for (const power of [1, 2])
        for (const margin of [0, 0.15, 0.3, 0.45, 0.6])
          configs.push({ weights, k, power, margin });
  let winning = null;
  for (const config of configs) {
    const predictions = [];
    for (const model of models) {
      const train = training.filter((x) => x.model !== model);
      const validation = training.filter((x) => x.model === model);
      if (!train.length || !validation.length) continue;
      predictions.push(...evaluate(validation, train, config));
    }
    const result = metrics(predictions);
    // Accuracy includes abstentions, and macro recall penalizes trivial
    // majority-class solutions. Prefer higher coverage only when accurate.
    const score = 0.65 * result.overallAccuracy + 0.35 * result.macroRecall;
    if (
      !winning ||
      score > winning.score + 1e-12 ||
      (Math.abs(score - winning.score) < 1e-12 &&
        result.coverage > winning.validation.coverage)
    ) {
      winning = { score, config, validation: result };
    }
  }
  return winning;
}
export function benchmarkMoodResearch(dataset) {
  const training = dataset.train,
    heldout = dataset.holdout;
  if (
    !Array.isArray(training) ||
    !Array.isArray(heldout) ||
    !training.length ||
    !heldout.length
  )
    throw Error('Missing audio samples');
  const trainModels = new Set(training.map((x) => x.model));
  const holdoutModels = new Set(heldout.map((x) => x.model));
  if ([...holdoutModels].some((x) => trainModels.has(x)))
    throw Error('Generator leakage into holdout');
  const baseline = { weights: DISTANCE_WEIGHTS[0], k: 5, power: 1, margin: 0.65 };
  const originalBaseline = heldout.map((row) => {
    const scales = Array(14).fill(1);
    const nn = training
      .map((r) => ({
        r,
        d: sqDistance(
          row.descriptor.values,
          r.descriptor.values,
          DISTANCE_WEIGHTS[0],
          scales,
        ),
      }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
    const votes = {};
    for (const x of nn)
      votes[x.r.label] = (votes[x.r.label] || 0) + 1 / Math.max(0.05, x.d);
    const sorted = Object.entries(votes).sort((a, b) => b[1] - a[1]);
    const confidence = sorted[0][1] / sorted.reduce((s, x) => s + x[1], 0);
    return {
      id: row.id,
      actual: row.label,
      model: row.model,
      predicted: confidence >= 0.65 ? sorted[0][0] : null,
      confidence,
    };
  });
  const winner = selectMoodResearchModel(training);
  const predictions = evaluate(heldout, training, winner.config);
  return {
    researchOnly: true,
    productionApproved: false,
    selection: 'leave-one-generator-out on training data only',
    finalHoldoutGenerators: [...holdoutModels],
    baseline: metrics(originalBaseline),
    selectedConfig: {
      k: winner.config.k,
      power: winner.config.power,
      margin: winner.config.margin,
      weights: winner.config.weights,
    },
    crossGeneratorValidation: winner.validation,
    finalHoldout: metrics(predictions),
    predictions,
    warnings: [
      'Single small generator-disjoint holdout is NOT enough to deploy.',
      'Human valence-arousal ratings are subjective and do not establish canonical emotions.',
      'Do not tune hyperparameters using the final holdout results.',
    ],
  };
}
if (process.argv[1] && process.argv[1].endsWith('evaluate-mood-descriptors.mjs')) {
  const json = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  process.stdout.write(JSON.stringify(benchmarkMoodResearch(json), null, 2) + '\n');
}
