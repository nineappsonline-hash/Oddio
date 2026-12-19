import { playbackEventInput, qualifiedPlayThresholdMs } from '@ai-music/contracts';
import { evaluateTrackAccess } from '@ai-music/db';
import { getSessionUser } from '@/lib/auth/session';
import { mutateDb } from '@/lib/data/db';
import { demoMode } from '@/lib/env';
import { loadStreamAsset, serviceClient } from '@/lib/data/supabase-store';
import { recordPlaybackEvent } from '@/lib/data/mutations';
import { AppError } from '@/lib/errors';
import {
  anonymousHash,
  assertSameOrigin,
  clientIp,
  jsonError,
  jsonOk,
  parseBody,
  rateLimit,
} from '@/lib/api-helpers';

export const runtime = 'nodejs';

/**
 * Playback is a hot path. The former implementation loaded every catalog,
 * account and event table before EACH progress event. That could time out
 * without the player noticing, leaving qualified_plays stuck at zero.
 *
 * Keep checks server-side; the existing playback_qualified DB trigger is the
 * ONLY writer of the production counter.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    rateLimit(`events:${clientIp(request)}`, 240, 60_000);
    const input = await parseBody(request, playbackEventInput);
    const user = await getSessionUser();
    const actor = user ? { id: user.id, roles: user.roles } : null;
    if (demoMode) {
      return jsonOk(mutateDb((db) => recordPlaybackEvent(db, actor, input)));
    }

    const client = serviceClient();
    const [asset, sessionResult] = await Promise.all([
      loadStreamAsset(input.trackId),
      client
        .from('playback_sessions')
        .select('id,user_id,anonymous_session_hash')
        .eq('id', input.sessionId)
        .maybeSingle(),
    ]);
    if (!asset) throw new AppError('not_found', 'Track not found', 404);
    if (sessionResult.error)
      throw new Error(`Playback session query failed: ${sessionResult.error.message}`);
    const session = sessionResult.data;
    if (!session) throw new AppError('not_found', 'Playback session not found', 404);
    if (
      (session.user_id && session.user_id !== actor?.id) ||
      (!session.user_id && session.anonymous_session_hash !== anonymousHash(request))
    ) {
      throw new AppError(
        'forbidden',
        'This playback session belongs to another listener',
        403,
      );
    }
    const allowed = evaluateTrackAccess(
      asset.track,
      { userId: actor?.id ?? null, roles: actor?.roles ?? [] },
      new Date(),
      asset.track.artistOwnerId,
    );
    if (!allowed.allowed)
      throw new AppError('playback_denied', 'Playback not authorized', 403);

    const threshold = qualifiedPlayThresholdMs(asset.track.durationMs);
    const [existing, greatest] = await Promise.all([
      client
        .from('playback_events')
        .select('id')
        .eq('session_id', input.sessionId)
        .eq('track_id', input.trackId)
        .eq('qualified', true)
        .limit(1)
        .maybeSingle(),
      client
        .from('playback_events')
        .select('audible_ms')
        .eq('session_id', input.sessionId)
        .eq('track_id', input.trackId)
        .order('audible_ms', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (existing.error || greatest.error) {
      throw new Error(
        `Playback event lookup failed: ${existing.error?.message ?? greatest.error?.message}`,
      );
    }
    const audibleMs = Math.max(input.audibleMs, greatest.data?.audible_ms ?? 0);
    const alreadyQualified = Boolean(existing.data);
    const shouldQualify = !alreadyQualified && threshold > 0 && audibleMs >= threshold;

    const { error: insertError } = await client.from('playback_events').insert({
      session_id: input.sessionId,
      track_id: input.trackId,
      event_type: input.eventType,
      audible_ms: audibleMs,
      qualified: shouldQualify,
      request_id: input.requestId,
    });
    if (insertError && insertError.code !== '23505') {
      throw new Error(`Playback event insert failed: ${insertError.message}`);
    }
    // A retry or concurrent qualified event may hit the unique partial index.
    // Treat it as already counted; never increment a second time.
    const { data: qualifiedEvent, error: qualificationError } = await client
      .from('playback_events')
      .select('id')
      .eq('session_id', input.sessionId)
      .eq('track_id', input.trackId)
      .eq('qualified', true)
      .limit(1)
      .maybeSingle();
    if (qualificationError) {
      throw new Error(
        `Playback qualification check failed: ${qualificationError.message}`,
      );
    }
    const { data: track, error: countError } = await client
      .from('tracks')
      .select('qualified_plays')
      .eq('id', input.trackId)
      .single();
    if (countError || !track) {
      throw new Error(
        `Playback count lookup failed: ${countError?.message ?? 'Missing track'}`,
      );
    }
    // Detect a missing or misconfigured production trigger explicitly:
    // do not tell listeners a play counted if the stored counter remains 0.
    if (qualifiedEvent && Number(track.qualified_plays ?? 0) < 1) {
      throw new Error(
        'Qualified event was stored, but the database counter was not incremented',
      );
    }
    return jsonOk({
      qualified: shouldQualify && !insertError,
      alreadyQualified:
        Boolean(qualifiedEvent) && (!shouldQualify || Boolean(insertError)),
      qualifiedPlays: Number(track.qualified_plays ?? 0),
      threshold,
      audibleMs,
    });
  } catch (error) {
    console.error('Playback event failed', error);
    return jsonError(error);
  }
}
