export function parseLink(raw) {
  try {
    const u = new URL(raw);
    if (
      !(
        (u.protocol === 'https:' && u.hostname === 'oddio.online' && !u.port) ||
        (u.protocol === 'oddio:' && u.hostname === 'open')
      ) ||
      u.username ||
      u.password
    )
      return null;
    const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (['en', 'ar'].includes(parts[0])) parts.shift();
    if (parts.some((p) => !p || p.length > 200 || /[\/\\\u0000-\u001f]/.test(p)))
      return null;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const id = (p) => (uuid.test(p) ? p.slice(0, 36) : p);
    if (
      parts.length === 2 &&
      ['tracks', 'albums', 'artists', 'playlists'].includes(parts[0])
    )
      return { kind: parts[0], id: parts[0] === 'artists' ? parts[1] : id(parts[1]) };
    if (
      parts.length === 3 &&
      parts[0] === 'podcasts' &&
      ['episodes', 'shows'].includes(parts[1])
    )
      return { kind: parts[1], id: parts[1] === 'episodes' ? id(parts[2]) : parts[2] };
    return null;
  } catch {
    return null;
  }
}
