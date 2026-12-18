#!/usr/bin/env node
/**
 * Train from permissioned, artist-reviewed local audio only.
 * No internet, paid API, or transfer of audio required.
 *
 * Input: JSON array with id, artistId, genreSlug, moodSlugs,
 * rightsBasis, consentScope, consent, consentRef, consentedAt,
 * artistReviewed, audioPath. Holdout uses completely different artists.
 * Output: gated descriptors and labels (no raw audio).
 */
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { analyzePcm16 } from '../workers/media/src/music-features.mjs';
import { extractAudioDescriptor } from '../workers/media/src/audio-descriptor.mjs';
import {
  trainAcousticModel,
  evaluateAcousticHoldout,
} from '../workers/media/src/acoustic-tag-classifier.mjs';

const ffmpeg = promisify(execFile),
  args = process.argv.slice(2);
const trainFile = args[0],
  holdoutFile = args[args.indexOf('--holdout') + 1],
  output = args[args.indexOf('--output') + 1];
if (
  !trainFile ||
  !holdoutFile ||
  !output ||
  holdoutFile.startsWith('--') ||
  output.startsWith('--')
) {
  console.error(
    'Usage: node scripts/train-acoustic-tags.mjs reviewed.json --holdout reviewed-holdout.json --output /private/oddio-model-v2.json',
  );
  process.exit(2);
}
async function readRows(filename) {
  const rows = JSON.parse(await fs.readFile(filename, 'utf8'));
  if (!Array.isArray(rows)) throw Error('Expected an array of reviewed tracks');
  const outputRows = [];
  for (const row of rows) {
    if (!row || typeof row.audioPath !== 'string' || !row.audioPath.trim())
      throw Error('Each row must point to a local audio file');
    const file = path.resolve(path.dirname(path.resolve(filename)), row.audioPath);
    const stats = await fs.stat(file);
    if (!stats.isFile() || stats.size > 300 * 1024 * 1024)
      throw Error('Unsafe or oversized training audio');
    const { stdout } = await ffmpeg(
      'ffmpeg',
      [
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        file,
        '-map',
        '0:a:0',
        '-t',
        '90',
        '-ac',
        '1',
        '-ar',
        '11025',
        '-f',
        's16le',
        'pipe:1',
      ],
      { encoding: 'buffer', timeout: 60000, maxBuffer: 3 * 1024 * 1024 },
    );
    const timing = analyzePcm16(stdout, 11025);
    const descriptor = extractAudioDescriptor(stdout, 11025, timing);
    if (!descriptor) throw Error('Audio too short, silent or corrupted: ' + row.id);
    const { audioPath: _audioPath, ...metadata } = row;
    outputRows.push({ ...metadata, descriptor });
  }
  return outputRows;
}
try {
  const train = await readRows(trainFile),
    heldout = await readRows(holdoutFile);
  const model = trainAcousticModel(train);
  const evaluation = evaluateAcousticHoldout(model, heldout);
  if (!evaluation.passed)
    throw Error('Independent holdout failed: ' + JSON.stringify(evaluation.metrics));
  const final = {
    ...model,
    heldoutValidation: {
      ...evaluation,
      reviewedAt: new Date().toISOString(),
      modelType: 'acoustic-genre-mood-v2',
    },
  };
  await fs.writeFile(output, JSON.stringify(final, null, 2), { flag: 'wx', mode: 0o600 });
  console.log(
    JSON.stringify({
      created: true,
      training: model.trainingDiagnostics,
      heldout: evaluation.metrics,
    }),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
