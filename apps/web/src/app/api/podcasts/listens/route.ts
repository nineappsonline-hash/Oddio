import { z } from 'zod';
import { demoMode } from '@/lib/env';
import { serviceClient } from '@/lib/data/supabase-store';
import {
  assertSameOrigin,
  clientIp,
  jsonError,
  jsonOk,
  parseBody,
  rateLimit,
} from '@/lib/api-helpers';
import { AppError } from '@/lib/errors';

export const runtime = 'nodejs';

const listenInput = z.object({
  episodeId: z.string().uuid(),
  sessionId: z.string().uuid(),
  audibleMs: z.number().int().min(1000).max(86_400_000),
});

/** Exactly one qualified listen per podcast playback session, including guests. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    rateLimit(`podcast-listens:${clientIp(request)}`, 120, 60_000);
    const input = await parseBody(request, listenInput);
    if (demoMode) return jsonOk({ counted: false });

    const db = serviceClient();
    const { data: episode, error: episodeError } = await db
      .from('podcast_episodes')
      .select('id,show_id,status,published_at,duration_seconds')
      .eq('id', input.episodeId)
      .maybeSingle();
    if (episodeError) throw episodeError;
    if (
      !episode ||
      episode.status !== 'published' ||
      !episode.published_at ||
      Date.parse(episode.published_at) > Date.now()
    ) {
      throw new AppError('not_found', 'Episode unavailable', 404);
    }
    const { data: show, error: showError } = await db
      .from('podcast_shows')
      .select('status')
      .eq('id', episode.show_id)
      .maybeSingle();
    if (showError) throw showError;
    if (!show || show.status !== 'published') {
      throw new AppError('not_found', 'Show unavailable', 404);
    }
    const durationMs = Math.round(Number(episode.duration_seconds ?? 0) * 1000);
    const threshold = durationMs > 0 ? Math.min(30_000, durationMs) : 30_000;
    if (input.audibleMs < threshold) {
      throw new AppError('invalid_input', 'Not enough listening time', 400);
    }
    const { error } = await db.from('podcast_episode_plays').upsert(
      {
        episode_id: input.episodeId,
        play_session_id: input.sessionId,
        audible_ms: input.audibleMs,
      },
      { onConflict: 'episode_id,play_session_id', ignoreDuplicates: true },
    );
    if (error) throw error;
    return jsonOk({ counted: true });
  } catch (error) {
    console.error('Podcast listening count failed', error);
    return jsonError(error);
  }
}
