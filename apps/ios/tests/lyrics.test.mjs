import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSrt, activeLine } from '../www/lyrics.mjs';
test('Arabic and English cues retain text and sort by time', () => {
  const cues = parseSrt(
    '\uFEFF2\r\n00:00:03,000 --> 00:00:05,000\r\nHello\r\n\r\n1\r\n00:00:00,500 --> 00:00:02,000\r\nأهلاً\r\n',
  );
  assert.deepEqual(cues, [
    { start: 0.5, end: 2, text: 'أهلاً' },
    { start: 3, end: 5, text: 'Hello' },
  ]);
  assert.equal(activeLine(cues, 0.49), '');
  assert.equal(activeLine(cues, 0.5), 'أهلاً');
  assert.equal(activeLine(cues, 2), '');
  assert.equal(activeLine(cues, 3), 'Hello');
  assert.equal(activeLine(cues, 5), '');
});
test('malformed and reversed intervals are ignored', () => {
  assert.deepEqual(
    parseSrt('1\ninvalid --> invalid\ntext\n\n2\n00:00:03,000 --> 00:00:02,000\ntext'),
    [],
  );
  assert.deepEqual(parseSrt(null), []);
});
test('seeking backward selects the correct line', () => {
  const cues = parseSrt(
    '00:00:00,000 --> 00:00:01,000\nFirst\n\n00:00:01,000 --> 00:00:02,000\nSecond',
  );
  assert.equal(activeLine(cues, 1.5), 'Second');
  assert.equal(activeLine(cues, 0.2), 'First');
});
