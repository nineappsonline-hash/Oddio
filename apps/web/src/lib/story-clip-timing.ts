/** Limit expensive 720×1280 story canvas redraws to the encoded frame rate. */
export const STORY_FRAME_INTERVAL_MS = 1000 / 24;

export function shouldPaintStoryFrame(nowMs: number, lastFrameMs: number): boolean {
  return Number.isFinite(nowMs) && nowMs - lastFrameMs >= STORY_FRAME_INTERVAL_MS;
}

/** Clip trim controls must never pass an invalid playback position to media. */
export function clampStoryStart(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(
    Math.max(0, Math.floor(seconds)),
    Math.max(0, Math.floor(duration - 1)),
  );
}
