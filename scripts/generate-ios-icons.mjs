#!/usr/bin/env node
/**
 * Generate opaque Apple touch icons from Oddio's ORIGINAL transparent logo.
 * The former 96px static icon was corrupted: never reuse its bytes.
 */
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'apps/web/public');
const original = join(publicDir, 'glossy-gradient-play-loop-logo.png');
const source = await readFile(original);
const metadata = await sharp(source).metadata();
assert.ok(
  metadata.width >= 512 && metadata.height >= 512,
  'Unexpectedly small original Oddio logo',
);
const trimmed = await sharp(source).trim({ threshold: 8 }).png().toBuffer();

for (const { width, name } of [
  { width: 180, name: 'oddio-apple-touch-v3.png' },
  { width: 512, name: 'oddio-home-icon-v3.png' },
]) {
  const logo = await sharp(trimmed)
    .resize(Math.round(width * 0.89), Math.round(width * 0.89), {
      fit: 'inside',
      kernel: sharp.kernel.lanczos3,
    })
    .png()
    .toBuffer();
  const logoInfo = await sharp(logo).metadata();
  const backdrop = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}" viewBox="0 0 ${width} ${width}">
      <defs>
        <radialGradient id="halo" cx="50%" cy="44%" r="73%">
          <stop offset="0%" stop-color="#20343b"/>
          <stop offset="50%" stop-color="#141b1f"/>
          <stop offset="100%" stop-color="#0b0d0f"/>
        </radialGradient>
      </defs>
      <rect width="${width}" height="${width}" fill="url(#halo)"/>
    </svg>`,
  );
  const png = await sharp({
    create: { width, height: width, channels: 4, background: '#101316' },
  })
    .composite([
      { input: backdrop, left: 0, top: 0 },
      {
        input: logo,
        left: Math.round((width - logoInfo.width) / 2),
        top: Math.round((width - logoInfo.height) / 2),
      },
    ])
    .flatten({ background: '#101316' })
    .removeAlpha()
    .png({ palette: false, compressionLevel: 9 })
    .toBuffer();
  const image = sharp(png);
  const info = await image.metadata();
  const stats = await image.stats();
  assert.equal(info.format, 'png');
  assert.equal(info.width, width);
  assert.equal(info.height, width);
  assert.equal(info.channels, 3);
  assert.ok(
    stats.channels.some((c) => c.stdev > 14),
    'Missing colored Oddio symbol',
  );
  assert.ok(
    stats.channels.every((c) => c.mean < 170),
    'Unexpected white background',
  );
  await writeFile(join(publicDir, name), png);
  console.log(
    `Generated ${name}: ${width}x${width}, ${png.length} bytes, opaque charcoal`,
  );
}
// Safari falls back to this conventional filename if the metadata is cached.
await writeFile(
  join(publicDir, 'apple-touch-icon.png'),
  await readFile(join(publicDir, 'oddio-apple-touch-v3.png')),
);
