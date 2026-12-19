// Pure queue preparation shared by track cards and the native player bridge.
// Preserve first occurrences so the JS and Swift queues agree on track IDs.
export function prepareQueue(track, tracks, limit = 100) {
  if (!track || typeof track.id !== 'string' || !track.id.trim())
    throw new Error('Invalid track');
  const selectedId = track.id;
  const shelf = Array.isArray(tracks) ? tracks : [];
  const ordered = [];
  const seen = new Set();
  for (const item of shelf) {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id))
      continue;
    seen.add(item.id);
    ordered.push(item);
  }
  if (!seen.has(selectedId)) ordered.unshift(track);
  const start = ordered.findIndex((item) => item.id === selectedId);
  const max = Math.max(1, Math.min(100, Math.trunc(limit) || 100));
  const left = Math.min(
    Math.max(0, start - Math.floor((max - 1) / 2)),
    Math.max(0, ordered.length - max),
  );
  return { startId: selectedId, tracks: ordered.slice(left, left + max) };
}
