import { describe, expect, it } from 'vitest';
import { parseStorySrt, storyLyricAt, storyLyricFrame } from './story-lyrics';

const example = `1
00:00:02,000 --> 00:00:05,000
Somewhere in the distance

2
00:00:05,000 --> 00:00:08,500
Before I knew your name

3
00:01:20,250 --> 00:01:24,000
وأنا معاك`;

describe('Instagram story timed lyrics', () => {
  it('renders large lyric frames from the media clock with surrounding cues', () => {
    const cues = parseStorySrt(example);
    const first = storyLyricFrame(cues, 2.3);
    expect(first.current).toBe('Somewhere in the distance');
    expect(first.next).toBe('Before I knew your name');
    expect(first.age).toBeCloseTo(0.3);
    const second = storyLyricFrame(cues, 5.2);
    expect(second.previous).toBe('Somewhere in the distance');
    expect(second.current).toBe('Before I knew your name');
  });

  it('keeps instrumental gaps free of words and respects offset', () => {
    const cues = parseStorySrt(example);
    expect(storyLyricFrame(cues, 8.6).current).toBeUndefined();
    expect(storyLyricFrame(cues, 80.25).current).toBe('وأنا معاك');
    expect(storyLyricFrame(cues, 82.25, 2).current).toBe('وأنا معاك');
    expect(storyLyricFrame(cues, Number.NaN).current).toBeUndefined();
  });

  it('keeps original timestamps and switches lines on the actual singing second', () => {
    const cues = parseStorySrt(example);
    expect(storyLyricAt(cues, 0)).toBeUndefined();
    expect(storyLyricAt(cues, 2)).toBe('Somewhere in the distance');
    expect(storyLyricAt(cues, 4.99)).toBe('Somewhere in the distance');
    expect(storyLyricAt(cues, 5)).toBe('Before I knew your name');
    expect(storyLyricAt(cues, 8.6)).toBeUndefined();
  });

  it('uses absolute track time, not 0-based excerpt time', () => {
    const cues = parseStorySrt(example);
    const selectedClipStart = 80;
    expect(storyLyricAt(cues, selectedClipStart + 0.3)).toBe('وأنا معاك');
    expect(storyLyricAt(cues, 0.3)).toBeUndefined();
  });

  it('parses Arabic and SRT hour/minute offsets correctly', () => {
    const cues = parseStorySrt(example);
    expect(cues[2]).toEqual({
      start: 80.25,
      end: 84,
      text: 'وأنا معاك',
    });
  });

  it('can delay or advance lyrics when SRT timing differs from the vocal track', () => {
    const cues = parseStorySrt(example);
    expect(storyLyricAt(cues, 2)).toBe('Somewhere in the distance');
    expect(storyLyricAt(cues, 2, 2)).toBeUndefined();
    expect(storyLyricAt(cues, 4, 2)).toBe('Somewhere in the distance');
    expect(storyLyricAt(cues, 4, -1)).toBe('Before I knew your name');
    expect(storyLyricAt(cues, 80.25, Number.NaN)).toBeUndefined();
  });

  it('never shows a previous line in a silent gap or invalid timestamp', () => {
    const cues = parseStorySrt(example);
    expect(storyLyricAt(cues, 70)).toBeUndefined();
    expect(storyLyricAt(cues, Number.NaN)).toBeUndefined();
    expect(storyLyricAt([], 4)).toBeUndefined();
  });
});
