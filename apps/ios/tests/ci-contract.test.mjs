import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../../../.github/workflows/ios-simulator.yml', import.meta.url), 'utf8');
const streamRoute = readFileSync(new URL('../../web/src/app/api/stream/[id]/route.ts', import.meta.url), 'utf8');

test('simulator native audio smoke accepts both full and partial stream responses', () => {
  const secondTrackPattern = workflow.split('native Next did not stream second MP3')[0];
  assert.match(secondTrackPattern, /GET \/api\/stream\/50000000-0000-4000-8000-000000000002\.\* \(200\|206\)/);
  assert.match(streamRoute, /status: 200/);
  assert.match(streamRoute, /status: 206/);
});

test('native decoding remains independently verified by the simulator', () => {
  const script = readFileSync(new URL('../native/simulator-smoke.sh', import.meta.url), 'utf8');
  assert.match(script, /Previous verified/);
  assert.match(script, /Resume verified/);
  assert.match(script, /Pause verified/);
  assert.match(script, /Next verified/);
});

test('local audio fixtures exist before the simulator backend starts', () => {
  const fixtures = workflow.indexOf('- name: Generate isolated playable demo MP3');
  const api = workflow.indexOf('- name: Start isolated local API');
  assert.ok(fixtures >= 0 && api > fixtures, 'local API must start after fixture generation');
  assert.match(workflow, /npm ci --no-audit --no-fund/);
});
