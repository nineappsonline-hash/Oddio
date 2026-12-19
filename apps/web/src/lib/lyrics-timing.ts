/** Synchronised lyrics cues are sorted by start. Binary search avoids scanning
 * every cue for every player progress event on mobile devices.
 * A seek into a gap must return -1, never the previous lyric.
 */
export type TimedLyricCue = { start: number; end: number; text: string };

export function activeLyricCueIndex(
  cues: readonly TimedLyricCue[],
  seconds: number,
): number {
  if (!Number.isFinite(seconds) || cues.length === 0) return -1;
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (cues[mid]!.start <= seconds) low = mid + 1;
    else high = mid;
  }
  const index = low - 1;
  if (index < 0) return -1;
  const cue = cues[index]!;
  return seconds >= cue.start && seconds < cue.end ? index : -1;
}

/** Guard async lyrics generation against a track switch while the request runs. */
export function isCurrentLyricRequest(
  requestedTrackId: string,
  activeTrackId: string | null | undefined,
): boolean {
  return Boolean(requestedTrackId) && requestedTrackId === activeTrackId;
}

/**
 * Whisper sometimes returns a whole verse as one timed cue. For the mobile
 * fullscreen player, split such cues into short, readable phrases. The
 * recorded lyrics stay untouched; these are view-only estimated sub-timings.
 */
export function compactLyricCues(
  cues: readonly TimedLyricCue[],
  maxCharacters = 48,
  maxWords = 8,
): TimedLyricCue[] {
  return cues.flatMap((cue) => {
    const words = cue.text.trim().split(/\s+/u).filter(Boolean);
    if (!words.length) return [];
    const chunks: string[] = [];
    let chunk = '';
    let count = 0;
    for (const word of words) {
      const candidate = chunk ? `${chunk} ${word}` : word;
      if (chunk && (candidate.length > maxCharacters || count >= maxWords)) {
        chunks.push(chunk);
        chunk = word;
        count = 1;
      } else {
        chunk = candidate;
        count += 1;
      }
    }
    if (chunk) chunks.push(chunk);
    if (chunks.length <= 1 || cue.end <= cue.start) return [{ ...cue }];
    const totalWeight = chunks.reduce((sum, text) => sum + text.length, 0);
    const span = cue.end - cue.start;
    let allocated = 0;
    return chunks.map((text, index) => {
      const start = cue.start + (allocated / totalWeight) * span;
      allocated += text.length;
      const end =
        index === chunks.length - 1
          ? cue.end
          : cue.start + (allocated / totalWeight) * span;
      return { start, end, text };
    });
  });
}
