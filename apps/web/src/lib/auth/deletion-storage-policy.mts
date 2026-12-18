// Pure planning layer. No credentials, network access, or deletion.
type Evidence =
  | { kind: 'original'; ownerId: string; trackId: string; key: string }
  | { kind: 'rendition'; ownerId: string; trackId: string; key: string }
  | { kind: 'podcast'; ownerId: string; episodeId: string; key: string }
  | { kind: 'track-artwork'; ownerId: string; trackId: string; key: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function planStorageCandidate(targetId: string, e: Evidence, shared: boolean) {
  if (shared || !uuid.test(targetId) || e.ownerId !== targetId) return null;
  if (e.kind === 'podcast') {
    if (
      !uuid.test(e.episodeId) ||
      !['mp3', 'm4a', 'aac'].some((ext) => e.key === `podcasts/${e.episodeId}.${ext}`)
    )
      return null;
    return {
      provider: 'r2',
      bucket: 'ai-music-streaming',
      objectKeys: [e.key],
      deletionAuthorized: false as const,
    };
  }
  if (!uuid.test(e.trackId)) return null;
  if (e.kind === 'original') {
    const segments = e.key.split('/');
    if (
      segments.length !== 3 ||
      segments[0] !== 'incoming' ||
      segments[1] !== targetId ||
      !uuid.test(segments[2])
    )
      return null;
    return {
      provider: 'r2',
      bucket: 'ai-music-originals',
      objectKeys: [e.key],
      deletionAuthorized: false as const,
    };
  }
  if (e.kind === 'rendition') {
    if (
      !e.key.startsWith(e.trackId + '/') ||
      !/^[-a-zA-Z0-9_]+\/[-a-zA-Z0-9_]+\.[a-zA-Z0-9]+$/.test(e.key)
    )
      return null;
    return {
      provider: 'r2',
      bucket: 'ai-music-streaming',
      objectKeys: [e.key],
      deletionAuthorized: false as const,
    };
  }
  if (e.kind === 'track-artwork' && e.key === `/api/studio/tracks/${e.trackId}/artwork`) {
    return {
      provider: 'supabase',
      bucket: 'track-artwork',
      objectKeys: ['png', 'jpg', 'webp', 'gif'].map((ext) => `${e.trackId}/cover.${ext}`),
      deletionAuthorized: false as const,
    };
  }
  return null;
}
