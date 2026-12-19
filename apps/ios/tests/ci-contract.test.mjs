import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(
  new URL('../../../.github/workflows/ios-simulator.yml', import.meta.url),
  'utf8',
);
const streamRoute = readFileSync(
  new URL('../../web/src/app/api/stream/[id]/route.ts', import.meta.url),
  'utf8',
);

test('simulator native audio smoke accepts both full and partial stream responses', () => {
  const secondTrackPattern = workflow.split('native Next did not stream second MP3')[0];
  assert.match(
    secondTrackPattern,
    /GET \/api\/stream\/50000000-0000-4000-8000-000000000002\.\* \(200\|206\)/,
  );
  assert.match(streamRoute, /status: 200/);
  assert.match(streamRoute, /status: 206/);
});

test('native decoding remains independently verified by the simulator', () => {
  const script = readFileSync(
    new URL('../native/simulator-smoke.sh', import.meta.url),
    'utf8',
  );
  assert.match(script, /Previous verified/);
  assert.match(script, /Resume verified/);
  assert.match(script, /Pause verified/);
  assert.match(script, /Next verified/);
});

test('local audio fixtures exist before the simulator backend starts', () => {
  const fixtures = workflow.indexOf('- name: Generate isolated playable demo MP3');
  const api = workflow.indexOf('- name: Start isolated local API');
  assert.ok(
    fixtures >= 0 && api > fixtures,
    'local API must start after fixture generation',
  );
  assert.match(workflow, /npm ci --no-audit --no-fund/);
});

test('repository-wide checks run before isolated iOS tests, with no missing source dependencies', () => {
  const rootTest = workflow.indexOf('node --test apps/ios/tests/ci-contract.test.mjs');
  const isolated = workflow.indexOf('cp -R apps/ios/. "$RUNNER_TEMP/oddio-ios/"');
  assert.ok(
    rootTest >= 0 && isolated > rootTest,
    'contract test needs repository files before isolation',
  );
  assert.match(
    workflow,
    /find tests -maxdepth 1 -type f -name '\*\.test\.mjs' ! -name 'ci-contract\.test\.mjs' -print0 \| xargs -0 node --test/,
  );
});

test('native integration validation precedes Xcode compilation', () => {
  const check = workflow.indexOf(
    '- name: Verify generated native player and background audio setup',
  );
  const build = workflow.indexOf('- name: Build unsigned simulator application');
  assert.ok(check >= 0 && build > check, 'native setup must be verified before Xcode');
  assert.match(workflow, /registerPluginInstance\(OddioAudioPlugin\(\)\)/);
  assert.match(workflow, /UIBackgroundModes/);
  assert.match(workflow, /OddioSimulatorAudioQA/);
});

test('Swift policy checks do not block the macOS simulator compiler', () => {
  assert.match(workflow, /  native-policy:\n    name: Swift playback policy \(Linux\)/);
  const policyJob = workflow.split('  native-policy:')[1].split('  build:')[0];
  const simulatorJob = workflow.split('  build:')[1];
  assert.match(
    policyJob,
    /swiftc apps\/ios\/native\/OddioQueuePolicy\.swift apps\/ios\/tests\/queue-policy\/main\.swift/,
  );
  assert.ok(
    !simulatorJob.includes('swiftc native/OddioQueuePolicy.swift'),
    'macOS must not be blocked by native-policy tests',
  );
  assert.match(simulatorJob, /xcodebuild -project ios\/App\/App\.xcodeproj/);
});
