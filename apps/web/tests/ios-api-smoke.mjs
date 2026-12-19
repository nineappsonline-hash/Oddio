import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:4317';
assert.equal(process.env.DEMO_MODE, 'true');
let cookie = '';
function qualifiedThreshold(durationMs) {
  return Math.min(30000, durationMs);
}
async function call(
  path,
  { method = 'GET', body, status = 200, auth = true, origin = base } = {},
) {
  const response = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: {
      ...(auth && cookie ? { cookie } : {}),
      ...(method !== 'GET' ? { origin, 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  assert.equal(response.status, status, path);
  const envelope = await response.json();
  assert.ok(
    Object.hasOwn(envelope, 'data') &&
      Object.hasOwn(envelope, 'error') &&
      envelope.requestId,
    path,
  );
  if (status === 200) assert.equal(envelope.error, null, path);
  else assert.ok(envelope.error, path);
  const setCookie = response.headers
    .getSetCookie()
    .find((s) => s.startsWith('aim_session='));
  if (setCookie) cookie = setCookie.split(';')[0];
  console.log(method, path, status);
  return envelope.data;
}
assert.equal(await call('/api/auth/session'), null);
const homepage = await call('/api/home');
assert.ok(homepage.hero?.id, 'Expected a published fixture track');
const trackId = homepage.hero.id;
assert.ok(await call('/api/search?q=music&limit=20'));
const directory = await call('/api/discovery/browse?kind=directory');
assert.ok(Array.isArray(directory.artists) && Array.isArray(directory.genres));
assert.ok(await call('/api/podcasts/catalog'));
await call('/api/library', { status: 401 });
await call('/api/auth/login', {
  method: 'POST',
  body: { email: 'listener@demo.local', password: 'wrong' },
  origin: 'https://invalid.example',
  status: 403,
});
const login = await call('/api/auth/login', {
  method: 'POST',
  body: { email: 'listener@demo.local', password: 'demo1234' },
});
assert.ok(login.userId && cookie);
assert.equal((await call('/api/auth/session')).id, login.userId);
assert.ok(await call('/api/library'));
// Exercise native player contract: authorization, token protection, HTTP byte ranges.
const playback = await call('/api/tracks/' + encodeURIComponent(trackId) + '/playback', {
  method: 'POST',
});
assert.equal(playback.trackId, trackId);
assert.ok(playback.sessionId && playback.streamUrl.startsWith('/api/stream/'));
const stream = await fetch(base + playback.streamUrl, {
  redirect: 'manual',
  headers: { range: 'bytes=0-127' },
});
assert.equal(stream.status, 206, 'Audio streaming must support iOS byte ranges');
assert.match(stream.headers.get('content-type') || '', /^audio\//);
assert.match(stream.headers.get('content-range') || '', /^bytes 0-127\/\d+$/);
const statedLength = stream.headers.get('content-length');
if (statedLength !== null) assert.equal(Number(statedLength), 128);
assert.equal((await stream.arrayBuffer()).byteLength, 128);
const invalid = await fetch(
  base + '/api/stream/' + encodeURIComponent(trackId) + '?token=invalid',
  { redirect: 'manual' },
);
assert.equal(invalid.status, 403);
const badRange = await fetch(base + playback.streamUrl, {
  headers: { range: 'bytes=999999999-' },
});
assert.equal(badRange.status, 416);
// Audible-time qualification must not increment twice within the same session.
const unique = () => crypto.randomUUID();
const event = (audibleMs, eventType = 'progress') =>
  call('/api/playback/events', {
    method: 'POST',
    body: {
      sessionId: playback.sessionId,
      trackId,
      eventType,
      audibleMs,
      requestId: unique(),
    },
  });
const before = await event(1000, 'start');
assert.equal(before.qualified, false);
const qualified = await event(qualifiedThreshold(playback.durationMs), 'qualified');
assert.equal(qualified.qualified, true);
assert.equal(qualified.qualifiedPlays, before.qualifiedPlays + 1);
const replay = await event(qualifiedThreshold(playback.durationMs) + 1000);
assert.equal(replay.qualified, false);
assert.equal(replay.qualifiedPlays, qualified.qualifiedPlays);
assert.ok((await call('/api/library')).history.some((t) => t.id === trackId));
// Check toggles, owned private playlist, and clean up all new mutations.
const initialLike = (await call('/api/library')).likedTracks.some(
  (t) => t.id === trackId,
);
const toggled = await call('/api/tracks/' + encodeURIComponent(trackId) + '/like', {
  method: 'POST',
});
assert.equal(toggled.liked, !initialLike);
assert.equal(
  (await call('/api/library')).likedTracks.some((t) => t.id === trackId),
  !initialLike,
);
const restored = await call('/api/tracks/' + encodeURIComponent(trackId) + '/like', {
  method: 'POST',
});
assert.equal(restored.liked, initialLike);
assert.equal(
  (await call('/api/library')).likedTracks.some((t) => t.id === trackId),
  initialLike,
);
const created = await call('/api/playlists', {
  method: 'POST',
  body: {
    title: 'iOS integration fixture',
    description: 'local ephemeral test',
    visibility: 'private',
  },
});
const playlistId = created.playlist.id;
assert.equal(created.playlist.visibility, 'private');
assert.ok((await call('/api/playlists')).playlists.some((p) => p.id === playlistId));
assert.ok(
  (
    await call('/api/playlists/' + playlistId + '/tracks', {
      method: 'POST',
      body: { trackId },
    })
  ).playlist.trackIds.includes(trackId),
);
assert.ok(
  !(
    await call(
      '/api/playlists/' + playlistId + '/tracks/' + encodeURIComponent(trackId),
      { method: 'DELETE' },
    )
  ).playlist.trackIds.includes(trackId),
);
assert.equal(
  (await call('/api/playlists/' + playlistId, { method: 'DELETE' })).deleted,
  true,
);
const deletionAvailability = await call('/api/auth/delete-account');
assert.equal(deletionAvailability.enabled, false);
assert.equal(deletionAvailability.status, null);
await call('/api/auth/delete-account', {
  method: 'POST',
  body: { password: 'demo1234', confirm: true },
  status: 422,
});
await call('/api/auth/logout', { method: 'POST' });
assert.equal(await call('/api/auth/session'), null);
await call('/api/library', { status: 401 });
console.log('Local demo HTTP smoke passed');
