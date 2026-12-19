export type StoryLyricCue = { start: number; end: number; text: string };

/** SRT cue times are absolute positions within the original audio file. */
export function parseStorySrt(value: string): StoryLyricCue[] {
  return value
    .replace(/\r/g, '')
    .trim()
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block.split('\n');
      const index = lines.findIndex((line) => line.includes('-->'));
      if (index < 0) return [];
      const parseTime = (input: string) => {
        const match = input.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/);
        return match
          ? Number(match[1] || 0) * 3600 +
              Number(match[2]) * 60 +
              Number(match[3]) +
              Number((match[4] ?? '0').padEnd(3, '0').slice(0, 3)) / 1000
          : NaN;
      };
      const [from, to] = (lines[index] ?? '').split('-->');
      const start = parseTime(from || '');
      const end = parseTime(to || '');
      const text = lines
        .slice(index + 1)
        .join(' ')
        .replace(/<[^>]*>/g, '')
        .trim();
      return Number.isFinite(start) && Number.isFinite(end) && end > start && text
        ? [{ start, end, text }]
        : [];
    })
    .sort((a, b) => a.start - b.start);
}

/** No closest-cue fallback: empty gaps must not show words before they're sung. */
/**
 * Positive offset delays the words relative to sound; negative offset makes
 * them appear earlier. Source SRT timing can differ from the sung vocals.
 */
export function storyLyricAt(
  cues: StoryLyricCue[],
  absoluteAudioSeconds: number,
  lyricOffsetSeconds = 0,
): string | undefined {
  if (!Number.isFinite(absoluteAudioSeconds) || !Number.isFinite(lyricOffsetSeconds))
    return undefined;
  const cueTime = absoluteAudioSeconds - lyricOffsetSeconds;
  return cues.find((cue) => cue.start <= cueTime && cueTime < cue.end)?.text;
}

/**
 * Frame-friendly lyric state for vertical video. Keep the same absolute audio
 * clock as playback and never display future words during an instrumental gap.
 */
export function storyLyricFrame(
  cues: StoryLyricCue[],
  absoluteAudioSeconds: number,
  lyricOffsetSeconds = 0,
): { current?: string; previous?: string; next?: string; age: number } {
  if (!Number.isFinite(absoluteAudioSeconds) || !Number.isFinite(lyricOffsetSeconds))
    return { age: 0 };
  const clock = absoluteAudioSeconds - lyricOffsetSeconds;
  const index = cues.findIndex((cue) => cue.start <= clock && clock < cue.end);
  if (index >= 0) {
    return {
      current: cues[index]?.text,
      previous: index > 0 ? cues[index - 1]?.text : undefined,
      next: cues[index + 1]?.text,
      age: Math.max(0, clock - (cues[index]?.start ?? clock)),
    };
  }
  const nextIndex = cues.findIndex((cue) => cue.start > clock);
  return {
    previous:
      nextIndex < 0
        ? cues.at(-1)?.text
        : nextIndex > 0
          ? cues[nextIndex - 1]?.text
          : undefined,
    next: nextIndex < 0 ? undefined : cues[nextIndex]?.text,
    age: 0,
  };
}
