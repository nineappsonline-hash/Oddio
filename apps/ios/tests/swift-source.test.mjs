import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../native/OddioAudioPlugin.swift', import.meta.url),
  'utf8',
);

test('AVPlayer asynchronous failure callbacks use unwrapped self correctly', () => {
  const failure = source.match(
    /self\.endFailureObserver = NotificationCenter\.default\.addObserver[\s\S]*?(?=\n\s*self\.failureObserver =)/,
  )?.[0];
  assert.ok(failure, 'missing native AVPlayer end-failure observer');
  assert.match(failure, /guard let self = self, self\.generation == current/);
  assert.doesNotMatch(failure, /self\?\.(recover|fail)\(/);

  const status = source.match(
    /self\.failureObserver = item\.observe[\s\S]*?(?=\n\s*self\.player\.replaceCurrentItem)/,
  )?.[0];
  assert.ok(status, 'missing native AVPlayer item status observer');
  assert.match(status, /guard let self = self, self\.generation == current/);
  assert.doesNotMatch(status, /self\?\.(recover|fail)\(/);
});

test('network retry and explicit resume keep distinct playback generations', () => {
  assert.match(source, /generation \+= 1/);
  assert.match(source, /retryPosition: resumeAt/);
  assert.match(source, /recoveryPosition = retryPosition/);
});
