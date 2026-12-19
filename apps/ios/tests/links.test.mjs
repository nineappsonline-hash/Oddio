import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLink } from '../www/links.mjs';
test('canonical routes and localized paths', () => {
  assert.deepEqual(parseLink('https://oddio.online/ar/artists/example'), {
    kind: 'artists',
    id: 'example',
  });
  assert.deepEqual(parseLink('oddio://open/en/podcasts/shows/example'), {
    kind: 'shows',
    id: 'example',
  });
  assert.deepEqual(
    parseLink(
      'https://oddio.online/en/tracks/12345678-1234-1234-1234-123456789abc-title',
    ),
    { kind: 'tracks', id: '12345678-1234-1234-1234-123456789abc' },
  );
});
test('reject external, malformed and unsupported routes', () => {
  for (const u of [
    'https://evil.example/en/tracks/a',
    'https://oddio.online.evil.example/en/tracks/a',
    'https://oddio.online/en/admin',
    'https://oddio.online/en/tracks/a%2Fb',
    'oddio://other/tracks/a',
    'https://oddio.online/en/tracks/%ZZ',
  ])
    assert.equal(parseLink(u), null, u);
});
