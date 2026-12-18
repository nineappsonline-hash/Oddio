/**
 * Independently audits whether a held-out genre benchmark provides evidence
 * enough to even consider (NOT automatically allow) production deployment.
 *
 * Use per-track artist IDs. Track-level random splits and small heldout groups
 * cannot validate music classification. No untrusted stored "passed" flag
 * is accepted; verdict is calculated from evaluated predictions.
 */
import fs from 'node:fs';
export function wilsonLower(correct, total, z = 1.96) {
  if (
    !Number.isInteger(total) ||
    total < 1 ||
    !Number.isInteger(correct) ||
    correct < 0 ||
    correct > total
  )
    return 0;
  const p = correct / total;
  const denom = 1 + (z * z) / total;
  return Math.max(
    0,
    (p +
      (z * z) / (2 * total) -
      z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) /
      denom,
  );
}
export function checkGenreReadiness({
  training,
  holdout,
  predictions,
  rightsVerified = false,
  modelRightsVerified = false,
}) {
  const errors = [];
  if (!Array.isArray(training) || !Array.isArray(holdout) || !Array.isArray(predictions))
    return { eligible: false, reasons: ['Missing training, holdout or prediction rows'] };
  const ids = new Set(training.map((r) => r.id));
  const artists = new Set(training.map((r) => r.artist));
  if (holdout.some((r) => ids.has(r.id) || artists.has(r.artist)))
    errors.push('Artist or recording leakage into heldout set');
  if (
    holdout.length !== predictions.length ||
    predictions.some((x, i) => x.id !== holdout[i]?.id)
  )
    errors.push('Incomplete or incorrectly aligned heldout predictions');
  const classes = [...new Set(training.map((r) => r.genre))];
  if (classes.length < 4) errors.push('At least 4 distinguishable genres required');
  if (!rightsVerified || !modelRightsVerified)
    errors.push('Source-recording and checkpoint training rights are not fully verified');
  const groupStats = {};
  for (const genre of classes) {
    const rows = holdout
      .map((row, i) => ({ ...row, predicted: predictions[i]?.predicted }))
      .filter((x) => x.genre === genre);
    const artistsCount = new Set(rows.map((x) => x.artist)).size;
    const correct = rows.filter((x) => x.predicted === genre).length;
    const covered = rows.filter(
      (x) => x.predicted !== null && x.predicted !== undefined,
    ).length;
    const lowerBound = wilsonLower(correct, rows.length);
    groupStats[genre] = {
      samples: rows.length,
      artists: artistsCount,
      covered,
      correct,
      recall: rows.length ? correct / rows.length : 0,
      lowerConfidenceRecall: lowerBound,
    };
    if (rows.length < 30 || artistsCount < 10)
      errors.push('Too few independent heldout tracks/artists for ' + genre);
    if (lowerBound < 0.65) errors.push('Poor confidence-bounded recall for ' + genre);
  }
  const covered = predictions.filter(
    (x) => x.predicted !== null && x.predicted !== undefined,
  );
  const correct = predictions.filter((x, i) => x.predicted === holdout[i]?.genre).length;
  const lowerPrecision = wilsonLower(correct, covered.length);
  const coverage = predictions.length ? covered.length / predictions.length : 0;
  if (lowerPrecision < 0.8) errors.push('Lower confidence-bound of precision below 80%');
  if (coverage < 0.65) errors.push('Coverage below 65%');
  if (holdout.length < 120) errors.push('Holdout below 120 independent recordings');
  return {
    eligible: errors.length === 0,
    reasons: errors,
    overall: {
      tracks: holdout.length,
      covered: covered.length,
      correct,
      coverage,
      observedPrecision: covered.length ? correct / covered.length : 0,
      precisionLower95: lowerPrecision,
    },
    genres: groupStats,
  };
}
if (process.argv[1]?.endsWith('genre-release-readiness.mjs') && process.argv[2]) {
  const obj = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const results = checkGenreReadiness(obj);
  process.stdout.write(JSON.stringify(results, null, 2) + '\n');
  process.exitCode = results.eligible ? 0 : 1;
}
