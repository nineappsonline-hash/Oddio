import { describe, expect, it } from 'vitest';
import { canonicalOddioShareUrl } from './share-url';

describe('public Oddio sharing links', () => {
  const base = 'https://oddio.online/ar/discover';
  it('keeps a canonical song link and drops arbitrary query or fragments', () => {
    expect(
      canonicalOddioShareUrl(
        '/ar/tracks/track-1?token=secret&campaign=test#lyrics',
        base,
      ),
    ).toBe('https://oddio.online/ar/tracks/track-1?preview=v2');
  });

  it('never copies invitation codes or session credentials', () => {
    const link = canonicalOddioShareUrl(
      '/ar/playlists/playlist?invite_code=abcdef&state=other&utm_source=shared#editor',
      base,
    );
    expect(link).toContain('utm_source=shared');
    expect(link).not.toContain('invite_code');
    expect(link).not.toContain('state');
    expect(link).not.toContain('#editor');
  });

  it('rejects cross-origin destinations instead of sharing attacker-controlled links', () => {
    expect(() => canonicalOddioShareUrl('https://evil.example/phish', base)).toThrow();
    expect(() => canonicalOddioShareUrl('//evil.example/phish', base)).toThrow();
    expect(() => canonicalOddioShareUrl('javascript:alert(1)', base)).toThrow();
  });

  it('uses oddio.online for known production and Vercel preview aliases', () => {
    expect(
      canonicalOddioShareUrl(
        '/ar/podcasts/shows/story-series?token=private',
        'https://oddio-7jglnrho5-9apps.vercel.app/ar/search',
      ),
    ).toBe('https://oddio.online/ar/podcasts/shows/story-series?preview=v2');
    expect(
      canonicalOddioShareUrl(
        '/en/tracks/song-1',
        'https://www.oddio.online/en/discover',
      ),
    ).toBe('https://oddio.online/en/tracks/song-1?preview=v2');
    expect(
      canonicalOddioShareUrl(undefined, 'http://localhost:3100/en/search'),
    ).toBe('http://localhost:3100/en/search');
  });

  it('supports the current same-origin page and canonical podcast share links', () => {
    expect(canonicalOddioShareUrl(undefined, base)).toBe(base);
    expect(canonicalOddioShareUrl('/en/podcasts/shows/show-1?secret=abc', base)).toBe(
      'https://oddio.online/en/podcasts/shows/show-1?preview=v2',
    );
  });
});
