import { describe, expect, it } from 'vitest';
import {
  decodeShortShareCode,
  encodeShortShareCode,
  shortStorySharePath,
} from './short-share-link';

const id = '8978b81a-3206-4e4d-8abc-9876543210ff';

describe('compact Oddio share URLs', () => {
  it('makes a short stable reversible track link', () => {
    const code = encodeShortShareCode('track', id);
    expect(code).toMatch(/^t[A-Za-z0-9_-]{22}$/);
    expect(decodeShortShareCode(code)).toEqual({ kind: 'track', id });
    expect(shortStorySharePath('en', 'track', id)).toBe(`/en/s/${code}`);
  });

  it('preserves podcast type and Arabic locale', () => {
    const code = encodeShortShareCode('podcast', id);
    expect(decodeShortShareCode(code)).toEqual({ kind: 'podcast', id });
    expect(shortStorySharePath('ar', 'podcast', id)).toBe(`/ar/s/${code}`);
  });

  it('rejects invalid or noncanonical public codes', () => {
    expect(decodeShortShareCode('x' + 'A'.repeat(22))).toBeNull();
    expect(decodeShortShareCode('tinvalid')).toBeNull();
    expect(decodeShortShareCode('t' + 'A'.repeat(21) + 'B')).toBeNull();
    expect(() => encodeShortShareCode('track', 'not-a-uuid')).toThrow();
  });

  it('does not expose titles, UUID hyphens, or analytics parameters', () => {
    const path = shortStorySharePath('en', 'track', id);
    expect(path).not.toContain('before-i-knew-your-name');
    expect(path).not.toContain('utm_');
    expect(path).not.toContain(id);
    expect(path.length).toBeLessThan(32);
  });
});
