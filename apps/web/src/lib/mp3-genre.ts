/**
 * Reads an existing ID3 Genre tag from a local MP3 file. This is NOT audio
 * classification: an untagged MP3 must still be categorized by its artist.
 * The file is read locally; no audio is sent to third-party services.
 */
import type { Genre } from '@ai-music/contracts';

const LEGACY_GENRES: Record<number, string> = {
  0: 'Blues',
  1: 'Classical',
  2: 'Country',
  3: 'Dance',
  4: 'Disco',
  5: 'Funk',
  6: 'Grunge',
  7: 'Hip-Hop',
  8: 'Jazz',
  9: 'Metal',
  10: 'New Age',
  11: 'Oldies',
  12: 'Other',
  13: 'Pop',
  14: 'R&B',
  15: 'Rap',
  16: 'Reggae',
  17: 'Rock',
  18: 'Techno',
  19: 'Industrial',
  20: 'Alternative',
  21: 'Ska',
  22: 'Death Metal',
  23: 'Pranks',
  24: 'Soundtrack',
  25: 'Euro-Techno',
  26: 'Ambient',
  27: 'Trip-Hop',
  28: 'Vocal',
  29: 'Jazz+Funk',
  30: 'Fusion',
  31: 'Trance',
  32: 'Classical',
  33: 'Instrumental',
  34: 'Acid',
  35: 'House',
  36: 'Game',
  37: 'Sound Clip',
  38: 'Gospel',
  39: 'Noise',
  40: 'Alternative Rock',
  41: 'Bass',
  42: 'Soul',
  43: 'Punk',
  44: 'Space',
  45: 'Meditative',
  46: 'Instrumental Pop',
  47: 'Instrumental Rock',
  48: 'Ethnic',
  49: 'Gothic',
  50: 'Darkwave',
  51: 'Techno-Industrial',
  52: 'Electronic',
  53: 'Pop-Folk',
  54: 'Eurodance',
  55: 'Dream',
  56: 'Southern Rock',
  57: 'Comedy',
  58: 'Cult',
  59: 'Gangsta',
  60: 'Top 40',
  61: 'Christian Rap',
  62: 'Pop',
  63: 'Rock',
  64: 'Christian Rock',
  65: 'Punk',
  66: 'Afro',
  67: 'R&B',
  68: 'Latin',
  69: 'Tango',
  70: 'Samba',
  71: 'Folklore',
  72: 'Ballad',
  73: 'Power Ballad',
  74: 'Rhythmic Soul',
  75: 'Freestyle',
  76: 'Duet',
  77: 'Punk',
  78: 'Drum & Bass',
  79: 'Club',
  80: 'House',
  81: 'Gospel',
  82: 'Noise',
  83: 'Alternative Rock',
  84: 'Acoustic',
  85: 'Soul',
  86: 'Pop',
  87: 'Rock',
  88: 'Rock',
  89: 'Electronic',
  90: 'Classical',
  91: 'Classical',
  92: 'Classical',
  93: 'Classical',
  94: 'Classical',
  95: 'Classical',
  96: 'Classical',
  97: 'Classical',
  98: 'Classical',
  99: 'Classical',
  100: 'Classical',
  101: 'Classical',
  102: 'Classical',
  103: 'Classical',
  104: 'Chillout',
  105: 'Disco',
  106: 'House',
  107: 'Electronic',
  108: 'Electronic',
  109: 'Ambient',
  110: 'Trance',
  111: 'Folk',
  112: 'Folk',
  113: 'Trance',
  114: 'Funk',
  115: 'Rock',
  116: 'Soundtrack',
  117: 'Pop',
  118: 'Pop',
  119: 'Chillout',
  120: 'Folk',
  121: 'Folk',
  122: 'Electronic',
  123: 'Dance',
  124: 'Electronic',
  125: 'Dance',
  126: 'Electronic',
  127: 'Electronic',
  128: 'Club',
  129: 'Electronic',
  130: 'Electronic',
  131: 'Rock',
  132: 'Rock',
  133: 'Rock',
  134: 'Rock',
  135: 'Soul',
  136: 'Rap',
  137: 'Hip-hop',
  138: 'Pop',
  139: 'Rock',
  140: 'Classical',
  141: 'Classical',
  142: 'Classical',
  143: 'Classical',
  144: 'Classical',
  145: 'Classical',
  146: 'Classical',
  147: 'Classical',
};
const ALIASES: Record<string, string> = {
  'hip hop': 'hip hop',
  hiphop: 'hip hop',
  'hip-hop': 'hip hop',
  'rhythm and blues': 'r and b',
  'r&b': 'r and b',
  rnb: 'r and b',
  electro: 'electronic',
  electronica: 'electronic',
  edm: 'edm',
  alternative: 'alternative rock',
  'alternative rock': 'alternative rock',
  lofi: 'lo fi',
  'lo-fi': 'lo fi',
  'drum and bass': 'electronic',
  dnb: 'electronic',
  'trap music': 'trap',
  arabic: 'arabic pop',
  'arabic music': 'arabic pop',
  oriental: 'oriental',
  sha3bi: 'shaabi',
  mahragan: 'mahraganat',
  khaleeji: 'khaleeji',
  'pop rock': 'pop',
  'indie pop': 'indie',
  'indie rock': 'indie',
  'dance pop': 'dance',
  'synth pop': 'synthwave',
  'deep house': 'deep house',
  orchestral: 'orchestral',
  'film score': 'cinematic',
};
function normalize(label: string): string {
  return label
    .normalize('NFKC')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function labels(raw: string): string[] {
  const values = raw
    .replace(/\0/g, ';')
    .split(/[;,/]/g)
    .map((x) => x.trim())
    .filter(Boolean);
  const found: string[] = [];
  for (const value of values) {
    // ID3v2 TCON: "(17)", "(17)Rock", "Rock", or NUL-separated genres.
    const encoded = /^\((\d{1,3})\)(.*)$/.exec(value);
    if (encoded) {
      const mapped = LEGACY_GENRES[Number(encoded[1])];
      if (mapped) found.push(mapped);
      if ((encoded[2] ?? '').trim()) found.push((encoded[2] ?? '').trim());
      continue;
    }
    const match = /^(\d{1,3})$/.exec(value);
    found.push(match ? (LEGACY_GENRES[Number(match[1])] ?? '') : value);
  }
  return found.filter(Boolean);
}
function readText(payload: Uint8Array): string {
  if (payload.length < 2) return '';
  const format = payload[0],
    data = payload.subarray(1);
  try {
    if (format === 0) return new TextDecoder('iso-8859-1').decode(data);
    if (format === 3) return new TextDecoder('utf-8', { fatal: false }).decode(data);
    if (format === 1 || format === 2) {
      const bom =
        (data[0] ?? 0) === 0xff && (data[1] ?? 0) === 0xfe
          ? 'utf-16le'
          : (data[0] ?? 0) === 0xfe && (data[1] ?? 0) === 0xff
            ? 'utf-16be'
            : null;
      const encoding = bom ?? (format === 2 ? 'utf-16be' : 'utf-16le');
      return new TextDecoder(encoding).decode(bom ? data.subarray(2) : data);
    }
  } catch {
    return '';
  }
  return '';
}
function readSyncsafe(buffer: Uint8Array, index: number): number {
  return (
    (((buffer[index] ?? 0) & 127) << 21) |
    (((buffer[index + 1] ?? 0) & 127) << 14) |
    (((buffer[index + 2] ?? 0) & 127) << 7) |
    ((buffer[index + 3] ?? 0) & 127)
  );
}
function readUint32(buffer: Uint8Array, index: number): number {
  return (
    ((buffer[index] ?? 0) * 16777216 +
      ((buffer[index + 1] ?? 0) << 16) +
      ((buffer[index + 2] ?? 0) << 8) +
      (buffer[index + 3] ?? 0)) >>>
    0
  );
}
export async function readMp3Genre(file: File): Promise<string | null> {
  if (!/\.mp3$/i.test(file.name)) return null;
  const head = new Uint8Array(await file.slice(0, 1024 * 256).arrayBuffer());
  if (head.length >= 10 && String.fromCharCode(...head.subarray(0, 3)) === 'ID3') {
    const version = head[3] ?? 0;
    if (version >= 2 && version <= 4 && head.slice(6, 10).every((b) => b < 128)) {
      const size = readSyncsafe(head, 6);
      // Capped tag scan: never trust unbounded frame sizes supplied by a file.
      if (size > 0 && size <= 1024 * 1024) {
        const bytes =
          size + 10 > head.length
            ? new Uint8Array(
                await file.slice(0, Math.min(size + 10, 1024 * 1024 + 10)).arrayBuffer(),
              )
            : head;
        let offset = 10;
        if ((bytes[5] ?? 0) & 0x40) {
          if (version === 3 && offset + 4 <= bytes.length)
            offset += 4 + readUint32(bytes, offset);
          else if (version === 4 && offset + 4 <= bytes.length)
            offset += readSyncsafe(bytes, offset);
        }
        while (offset + (version === 2 ? 6 : 10) <= bytes.length && offset < size + 10) {
          const frameHeader = version === 2 ? 6 : 10;
          const id = new TextDecoder('ascii').decode(
            bytes.subarray(offset, offset + (version === 2 ? 3 : 4)),
          );
          if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
          const length =
            version === 2
              ? ((bytes[offset + 3] ?? 0) << 16) |
                ((bytes[offset + 4] ?? 0) << 8) |
                (bytes[offset + 5] ?? 0)
              : version === 4
                ? readSyncsafe(bytes, offset + 4)
                : readUint32(bytes, offset + 4);
          const bodyStart = offset + frameHeader;
          if (length <= 0 || bodyStart + length > bytes.length) break;
          // Skip compressed/encrypted frames rather than misread them.
          const protectedFrame =
            version !== 2 &&
            ((version === 3 && ((bytes[offset + 9] ?? 0) & 0xc0) !== 0) ||
              (version === 4 && ((bytes[offset + 9] ?? 0) & 0x0c) !== 0));
          if ((id === 'TCON' || id === 'TCO') && !protectedFrame) {
            const result = readText(bytes.subarray(bodyStart, bodyStart + length)).trim();
            if (result) return result;
          }
          offset = bodyStart + length;
        }
      }
    }
  }
  // ID3v1 stores a single genre byte at the very end of the MP3.
  if (file.size >= 128) {
    const tail = new Uint8Array(await file.slice(-128).arrayBuffer());
    if (String.fromCharCode(...tail.subarray(0, 3)) === 'TAG') {
      return LEGACY_GENRES[tail[127] ?? 0] ?? null;
    }
  }
  return null;
}
export function matchMp3Genre(raw: string, genres: readonly Genre[]): Genre | null {
  for (const candidate of labels(raw)) {
    const normalized = normalize(candidate);
    const alias = normalize(ALIASES[candidate.toLowerCase()] ?? candidate);
    const result = genres.find(
      (g) =>
        g.active &&
        [g.slug, g.labelEn, g.labelAr].some(
          (label) => normalize(label) === alias || normalize(label) === normalized,
        ),
    );
    if (result) return result;
  }
  return null;
}
