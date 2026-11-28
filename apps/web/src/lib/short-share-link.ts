/** Compact reversible public IDs: a 36-character UUID becomes 22 URL-safe chars.
 * No link database, tracking parameters, account details or expiring tokens.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ShortShareKind = 'track' | 'podcast';

export function encodeShortShareCode(kind: ShortShareKind, uuid: string): string {
  if (!UUID_PATTERN.test(uuid)) throw new Error('Invalid share item ID');
  const hex = uuid.replace(/-/g, '').toLowerCase();
  const bytes = hex
    .match(/.{2}/g)!
    .map((pair) => String.fromCharCode(parseInt(pair, 16)));
  const base64url = btoa(bytes.join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return (kind === 'track' ? 't' : 'p') + base64url;
}

export function decodeShortShareCode(
  code: string,
): { kind: ShortShareKind; id: string } | null {
  if (!/^[tp][a-zA-Z0-9_-]{22}$/.test(code)) return null;
  try {
    const kind = code[0] === 't' ? 'track' : 'podcast';
    const b64 = code.slice(1).replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(b64 + '==');
    if (binary.length !== 16) return null;
    const hex = Array.from(binary, (char) =>
      char.charCodeAt(0).toString(16).padStart(2, '0'),
    ).join('');
    const id = [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
    // Reject non-canonical trailing bits / alternate encodings.
    if (encodeShortShareCode(kind, id) !== code) return null;
    return { kind, id };
  } catch {
    return null;
  }
}

export function shortStorySharePath(
  locale: 'ar' | 'en',
  kind: ShortShareKind,
  uuid: string,
): string {
  // The public /go route issues an HTTP 307 redirect for social crawlers.
  // Locale is selected from the visitor's preferences on arrival.
  void locale;
  return `/go/${encodeShortShareCode(kind, uuid)}`;
}
