import { describe, expect, it } from 'vitest';
import {
  activeLyricCueIndex,
  compactLyricCues,
  isCurrentLyricRequest,
} from './lyrics-timing';

const cues = [
  { start: 1, end: 2.5, text: 'one' },
  { start: 4, end: 6, text: 'two' },
  { start: 8, end: 10, text: 'three' },
];

describe('synchronised lyrics cue selection', () => {
  it('selects the active cue and returns -1 for gaps and invalid times', () => {
    expect(activeLyricCueIndex(cues, 1)).toBe(0);
    expect(activeLyricCueIndex(cues, 2.49)).toBe(0);
    expect(activeLyricCueIndex(cues, 2.5)).toBe(-1);
    expect(activeLyricCueIndex(cues, 4)).toBe(1);
    expect(activeLyricCueIndex(cues, 9)).toBe(2);
    expect(activeLyricCueIndex(cues, 10)).toBe(-1);
    expect(activeLyricCueIndex(cues, Number.NaN)).toBe(-1);
  });
  it('handles hundreds of cues and late seeks without a linear scan', () => {
    const long = Array.from({ length: 1200 }, (_, i) => ({
      start: i * 3,
      end: i * 3 + 2,
      text: String(i),
    }));
    expect(activeLyricCueIndex(long, 3501)).toBe(1167);
    expect(activeLyricCueIndex(long, 3503)).toBe(-1);
    expect(activeLyricCueIndex([], 1)).toBe(-1);
  });
});

describe('asynchronous lyrics request safety', () => {
  it('accepts a response only while its track is still selected', () => {
    expect(isCurrentLyricRequest('track-a', 'track-a')).toBe(true);
    expect(isCurrentLyricRequest('track-a', 'track-b')).toBe(false);
    expect(isCurrentLyricRequest('track-a', null)).toBe(false);
    expect(isCurrentLyricRequest('', '')).toBe(false);
  });
});

describe('compact mobile lyrics', () => {
  it('splits oversized transcription paragraphs without changing word order', () => {
    const text =
      'I thanked you like you done me some small favor On your way back home Nothing bad happened So why does it hurt this bad No I broke a promise';
    const items = compactLyricCues([{ start: 10, end: 30, text }]);
    expect(items.length).toBeGreaterThan(2);
    expect(items.every((item) => item.text.length <= 48)).toBe(true);
    expect(items.map((item) => item.text).join(' ')).toBe(text);
    expect(items[0]?.start).toBe(10);
    expect(items.at(-1)?.end).toBe(30);
    for (let i = 0; i < items.length - 1; i++) {
      expect(items[i]?.end).toBeCloseTo(items[i + 1]!.start);
    }
    expect(activeLyricCueIndex(items, 15)).not.toBe(-1);
  });
  it('preserves short cues and instrumental gaps', () => {
    const items = compactLyricCues(cues);
    expect(items).toEqual(cues);
    expect(activeLyricCueIndex(items, 3)).toBe(-1);
  });
  it('supports Arabic and unbroken long words without dropping content', () => {
    const original =
      'في يوم من الأيام كنت فاكر إن الكلام ده ممكن يغير كل اللي فات وعرفت بعد كده إني محتاج أبدأ من جديد';
    const items = compactLyricCues([{ start: 0, end: 13, text: original }]);
    expect(items.map((c) => c.text).join(' ')).toBe(original);
    expect(items.length).toBeGreaterThan(1);
  });
});
