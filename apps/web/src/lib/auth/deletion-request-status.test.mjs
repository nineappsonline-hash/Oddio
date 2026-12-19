import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeDeletionStatus } from './deletion-request-status.ts';
test('allow only recognized deletion states', () => {
  for (const state of ['pending', 'processing', 'failed', 'completed'])
    assert.equal(safeDeletionStatus(state), state);
  for (const value of [null, undefined, '', 'approved', 'deleted', {}, 0, true])
    assert.equal(safeDeletionStatus(value), null);
});
