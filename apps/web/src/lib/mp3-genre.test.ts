import { describe, expect, it } from 'vitest';
import type { Genre } from '@ai-music/contracts';
import { readMp3Genre, matchMp3Genre } from './mp3-genre';

const catalog = [
  { id: 'g-rock', slug: 'rock', labelEn: 'Rock', labelAr: 'روك', active: true },
  { id: 'g-pop', slug: 'pop', labelEn: 'Pop', labelAr: 'بوب', active: true },
  { id: 'g-rnb', slug: 'r-b', labelEn: 'R&B', labelAr: 'آر آند بي', active: true },
] as Genre[];

function sample(bytes: Uint8Array): File {
  const blob = new Blob(
    [
      bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer,
    ],
    { type: 'audio/mpeg' },
  );
  return Object.assign(blob, { name: 'demo.mp3' }) as File;
}
function tagged(text: string): File {
  const payload = new TextEncoder().encode(text);
  const frameSize = payload.length + 1;
  const tagSize = frameSize + 10;
  const bytes = new Uint8Array(tagSize + 10 + 10);
  bytes.set([73, 68, 51, 3, 0, 0], 0); // ID3v2.3
  bytes.set([0, 0, 0, tagSize], 6);
  bytes.set([84, 67, 79, 78], 10); // TCON
  bytes.set([0, 0, 0, frameSize], 14);
  bytes[20] = 3; // UTF-8
  bytes.set(payload, 21);
  return sample(bytes);
}

describe('local MP3 genre autofill', () => {
  it('reads an ID3v2.3 TCON frame without uploading audio', async () => {
    expect(await readMp3Genre(tagged('Pop'))).toBe('Pop');
  });
  it('understands numbered ID3 genres', async () => {
    expect(matchMp3Genre((await readMp3Genre(tagged('(17)Rock')))!, catalog)?.slug).toBe(
      'rock',
    );
  });
  it('does not claim a genre for an untagged MP3', async () => {
    expect(await readMp3Genre(sample(new Uint8Array(160)))).toBeNull();
  });
  it('uses only active catalog genres', () => {
    expect(matchMp3Genre('R&B', catalog)?.id).toBe('g-rnb');
    expect(matchMp3Genre('Totally unknown genre', catalog)).toBeNull();
  });
});
