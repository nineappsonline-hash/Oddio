import { describe, expect, it } from 'vitest';
import {
  clampStoryStart,
  hasStoryAudioAdvanced,
  shouldPaintStoryFrame,
  STORY_FRAME_INTERVAL_MS,
} from './story-clip-timing';

describe('story video pacing', () => {
  it('always paints the initial prepared frame', () => {
    expect(shouldPaintStoryFrame(0, Number.NEGATIVE_INFINITY)).toBe(true);
  });

  it('limits an expensive story canvas to 24 frames per second', () => {
    expect(shouldPaintStoryFrame(1016, 1000)).toBe(false);
    expect(shouldPaintStoryFrame(1028, 1000)).toBe(false);
    expect(shouldPaintStoryFrame(1000 + STORY_FRAME_INTERVAL_MS, 1000)).toBe(true);
    expect(shouldPaintStoryFrame(1050, 1000)).toBe(true);
  });

  it('rejects invalid animation timestamps', () => {
    expect(shouldPaintStoryFrame(Number.NaN, 0)).toBe(false);
  });
});

describe('repeatable story trim selection', () => {
  it('allows moving the thumb repeatedly to any second', () => {
    let start = clampStoryStart(23, 180);
    expect(start).toBe(23);
    start = clampStoryStart(71, 180);
    expect(start).toBe(71);
    start = clampStoryStart(8, 180);
    expect(start).toBe(8);
  });

  it('clamps start to the available source duration', () => {
    expect(clampStoryStart(-10, 15)).toBe(0);
    expect(clampStoryStart(999, 15)).toBe(14);
    expect(clampStoryStart(3.9, 15)).toBe(3);
    expect(clampStoryStart(50, 0)).toBe(0);
    expect(clampStoryStart(Number.NaN, 15)).toBe(0);
  });
});

describe('story recorder startup', () => {
  it('does not start encoding just because a playing event fired', () => {
    const start = 42;
    expect(hasStoryAudioAdvanced(start, start)).toBe(false);
    expect(hasStoryAudioAdvanced(start + 0.01, start)).toBe(false);
    expect(hasStoryAudioAdvanced(start + 0.05, start)).toBe(true);
  });

  it('works for clips from the beginning and from later in the track', () => {
    expect(hasStoryAudioAdvanced(0.05, 0)).toBe(true);
    expect(hasStoryAudioAdvanced(120.06, 120)).toBe(true);
    expect(hasStoryAudioAdvanced(120, 120)).toBe(false);
    expect(hasStoryAudioAdvanced(2, 120)).toBe(false);
  });

  it('never starts with an invalid media clock', () => {
    expect(hasStoryAudioAdvanced(Number.NaN, 0)).toBe(false);
    expect(hasStoryAudioAdvanced(5, Number.NaN)).toBe(false);
  });
});
