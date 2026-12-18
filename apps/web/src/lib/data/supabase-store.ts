import { cache } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Album,
  Artist,
  AudioAsset,
  Comment,
  Genre,
  Mood,
  Notification,
  Playlist,
  Report,
  Track,
} from '@ai-music/contracts';
import { env } from '@/lib/env';
import type { TrackAccessFields } from '@ai-music/db';
import { buildQualifiedListeningHistory } from './listening-history';
import type {
  DemoDb,
  DemoUser,
  FeaturedSlotRecord,
  FollowRecord,
  LikeRecord,
  NotificationPreferenceRecord,
  PlaybackEventRecord,
  PlaybackSessionRecord,
  PlaylistFollowRecord,
  QuotaLimitRecord,
  UploadEventRecord,
  VerificationRequestRecord,
} from './types';

/**
 * Snapshot adapter for the Postgres/Supabase schema in `supabase/migrations`.
 *
 * The application's domain logic (queries.ts / mutations.ts) is written against
 * an in-memory `DemoDb` graph. This module loads that graph from PostgREST and
 * writes back only the rows that changed, so the same pure functions serve both
 * the demo JSON store and Postgres.
 *
 * Trade-offs, deliberately accepted for this first production step:
 * - One snapshot per request (N selects). Fine for the first 10k users; replace
 *   with targeted queries when read volume grows.
 * - Reads use the service role, so authorization stays in `packages/db` +
 *   route handlers, exactly as in demo mode. RLS still protects client access.
 */

type Row = Record<string, unknown>;

let cached: SupabaseClient | null = null;

export function serviceClient(): SupabaseClient {
  if (!env.supabaseUrl) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is not configured');
  }
  if (!env.supabaseServiceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
  }
  if (!cached) {
    cached = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}

const PAGE = 1000;

function normalizePageSize(limit: number): number {
  return Number.isFinite(limit) ? Math.max(1, Math.min(50, Math.floor(limit))) : 25;
}

function normalizePageOffset(cursor?: string): number {
  return cursor && /^\d+$/.test(cursor) ? Math.min(100000, Number(cursor)) : 0;
}

async function fetchAll(table: string, columns = '*'): Promise<Row[]> {
  const client = serviceClient();
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from(table)
      .select(columns)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Failed to read ${table}: ${error.message}`);
    rows.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/**
 * Indexed, server-only full-text search. The RPC has no anon/authenticated
 * EXECUTE permission: callers always use the private service client here.
 */
export async function searchPublishedTrackPage({
  query,
  genreSlug,
  moodSlug,
  language,
  country,
  sort,
  cursor,
  limit = 25,
  arabicOnly = false,
}: {
  query?: string;
  genreSlug?: string;
  moodSlug?: string;
  language?: string;
  country?: string;
  sort?: string;
  cursor?: string;
  limit?: number;
  arabicOnly?: boolean;
}): Promise<{ ids: string[]; total: number; nextCursor: string | null }> {
  const client = serviceClient();
  const resolveCategory = async (table: 'genres' | 'moods', slug?: string) => {
    if (!slug) return null;
    const { data, error } = await client
      .from(table)
      .select('id')
      .eq('slug', slug)
      .eq('active', true)
      .maybeSingle();
    if (error) throw new Error(`Could not resolve ${table}: ${error.message}`);
    return data?.id ? String(data.id) : '';
  };
  const [genreId, moodId] = await Promise.all([
    resolveCategory('genres', genreSlug),
    resolveCategory('moods', moodSlug),
  ]);
  if (genreId === '' || moodId === '') return { ids: [], total: 0, nextCursor: null };
  const offset = normalizePageOffset(cursor);
  const size = normalizePageSize(limit);
  const { data, error } = await client.rpc('oddio_search_tracks_page', {
    p_query: (query ?? '').slice(0, 160),
    p_genre_id: genreId,
    p_mood_id: moodId,
    p_language: language || null,
    p_country: country || null,
    p_sort: sort || 'relevant',
    p_offset: offset,
    p_limit: size,
    p_arabic_only: arabicOnly,
  });
  if (error) throw new Error(`Indexed track search failed: ${error.message}`);
  const rows = (data ?? []) as Array<{ track_id: string; total_count: number }>;
  const total = Number(rows[0]?.total_count ?? 0);
  return {
    ids: rows.map((row) => row.track_id),
    total,
    nextCursor: offset + size < total ? String(offset + size) : null,
  };
}

/** Database-backed pagination for public catalog filters (no free-text term).
 * Free-text/artist alias searches keep the existing comprehensive search
 * until a dedicated indexed search RPC is deployed.
 */
export async function findPagedPublicTrackIds({
  genreSlug,
  language,
  sort,
  cursor,
  limit = 25,
  arabicOnly = false,
}: {
  genreSlug?: string;
  language?: string;
  sort?: string;
  cursor?: string;
  limit?: number;
  arabicOnly?: boolean;
}): Promise<{ ids: string[]; total: number; nextCursor: string | null }> {
  const client = serviceClient();
  const size = normalizePageSize(limit);
  const offset = normalizePageOffset(cursor);
  let genreId: string | undefined;
  if (genreSlug) {
    const { data, error } = await client
      .from('genres')
      .select('id')
      .eq('slug', genreSlug)
      .eq('active', true)
      .maybeSingle();
    if (error) throw new Error(`Failed to resolve genre: ${error.message}`);
    if (!data?.id) return { ids: [], total: 0, nextCursor: null };
    genreId = String(data.id);
  }
  let builder = client
    .from('tracks')
    .select('id', { count: 'exact' })
    .eq('review_status', 'approved')
    .eq('publish_status', 'published')
    .eq('visibility', 'public')
    .lte('release_at', new Date().toISOString());
  if (genreId) {
    // Genre identifiers originate from DB, not from untrusted filter syntax.
    builder = builder.or(`genre_id.eq.${genreId},genre_ids.cs.{${genreId}}`);
  }
  if (language) builder = builder.eq('language_code', language);
  if (arabicOnly) builder = builder.ilike('language_code', 'ar%');
  if (sort === 'newest') builder = builder.order('release_at', { ascending: false });
  else builder = builder.order('qualified_plays', { ascending: false });
  const { data, error, count } = await builder
    .order('id', { ascending: true })
    .range(offset, offset + size - 1);
  if (error) throw new Error(`Failed to search published tracks: ${error.message}`);
  const total = count ?? 0;
  return {
    ids: (data ?? []).map((row) => String(row.id)),
    total,
    nextCursor: offset + size < total ? String(offset + size) : null,
  };
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function iso(value: unknown, fallback = new Date(0).toISOString()): string {
  if (typeof value === 'string' && value) return value;
  return fallback;
}

function bool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const list = map.get(id);
    if (list) list.push(row);
    else map.set(id, [row]);
  }
  return map;
}

function audioAsset(row: Row): AudioAsset {
  return {
    kind: row.kind === 'original' ? 'original' : 'rendition',
    objectKey: text(row.object_key),
    format: text(row.format, 'mp3'),
    bitrateKbps: num(row.bitrate_kbps, 320),
    sampleRate: num(row.sample_rate, 44100),
    channels: num(row.channels, 2),
    bytes: num(row.bytes),
    sha256: text(row.sha256),
    processingStatus: text(
      row.processing_status,
      'ready',
    ) as AudioAsset['processingStatus'],
  };
}

/**
 * Playback authorization previously called mutateRuntimeDb, which hydrated and
 * diffed the whole database before every Play. This performs the existing
 * 15-minute session reuse with only the playback_sessions table.
 */
export async function touchPlaybackSession(
  userId: string | null,
  anonymousHash: string | null,
): Promise<string> {
  const client = serviceClient();
  const lookup = client
    .from('playback_sessions')
    .select('id')
    .gt('last_seen_at', new Date(Date.now() - 15 * 60_000).toISOString())
    .order('last_seen_at', { ascending: false })
    .limit(1);
  const result = userId
    ? await lookup.eq('user_id', userId).maybeSingle()
    : await lookup
        .eq('anonymous_session_hash', anonymousHash ?? '')
        .is('user_id', null)
        .maybeSingle();
  if (result.error)
    throw new Error(`Playback session lookup failed: ${result.error.message}`);
  if (result.data?.id) {
    const { error } = await client
      .from('playback_sessions')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', result.data.id);
    if (error) throw new Error(`Playback session update failed: ${error.message}`);
    return String(result.data.id);
  }
  const { data, error } = await client
    .from('playback_sessions')
    .insert({
      user_id: userId,
      anonymous_session_hash: userId ? null : anonymousHash,
    })
    .select('id')
    .single();
  if (error || !data)
    throw new Error(`Playback session creation failed: ${error?.message}`);
  return String(data.id);
}

/**
 * Streaming hot path: avoid rebuilding the entire application snapshot for
 * every browser Range request. Authorization is still evaluated by the
 * streaming route against current track flags and artist ownership.
 */
export async function loadStreamAsset(trackId: string): Promise<{
  track: {
    visibility: TrackAccessFields['visibility'];
    reviewStatus: TrackAccessFields['reviewStatus'];
    publishStatus: TrackAccessFields['publishStatus'];
    releaseAt: string;
    durationMs: number;
    explicit: boolean;
    artistOwnerId: string | null;
  };
  audio: AudioAsset | null;
} | null> {
  const client = serviceClient();
  const { data: track, error: trackError } = await client
    .from('tracks')
    .select(
      'id,artist_id,visibility,review_status,publish_status,release_at,duration_ms,explicit',
    )
    .eq('id', trackId)
    .maybeSingle();
  if (trackError) throw new Error(`Stream track lookup failed: ${trackError.message}`);
  if (!track) return null;

  const [artistResponse, audioResponse] = await Promise.all([
    client
      .from('artists')
      .select('owner_user_id')
      .eq('id', track.artist_id)
      .maybeSingle(),
    client
      .from('audio_assets')
      .select(
        'kind,object_key,format,bitrate_kbps,sample_rate,channels,bytes,sha256,processing_status',
      )
      .eq('track_id', trackId),
  ]);
  if (artistResponse.error)
    throw new Error(`Stream artist lookup failed: ${artistResponse.error.message}`);
  if (audioResponse.error)
    throw new Error(`Stream asset lookup failed: ${audioResponse.error.message}`);

  const assets = ((audioResponse.data ?? []) as Row[]).map(audioAsset);
  const audio =
    assets.find(
      (asset) => asset.kind === 'rendition' && asset.processingStatus === 'ready',
    ) ??
    assets.find((asset) => asset.processingStatus === 'ready') ??
    assets.find((asset) => asset.kind === 'original') ??
    null;
  return {
    track: {
      visibility: track.visibility as TrackAccessFields['visibility'],
      reviewStatus: track.review_status as TrackAccessFields['reviewStatus'],
      publishStatus: track.publish_status as TrackAccessFields['publishStatus'],
      releaseAt: track.release_at,
      durationMs: Number(track.duration_ms) || 0,
      explicit: track.explicit,
      artistOwnerId: artistResponse.data?.owner_user_id ?? null,
    },
    audio,
  };
}

/**
 * Homepage discovery only needs public catalog and the active listener's signals.
 * Keep the full snapshot for legacy admin/write routes; never query staff,
 * moderation, notification or audit tables just to render the storefront.
 */
export async function loadDbFromSupabase(
  options: {
    homeViewerId?: string | null;
    homeOnly?: boolean;
    searchTrackIds?: string[];
  } = {},
): Promise<DemoDb> {
  const homeOnly = options.homeOnly === true;
  const viewerId = options.homeViewerId ?? null;
  const empty = (): Promise<Row[]> => Promise.resolve([]);
  const pagedIds = options.searchTrackIds;
  const pageRows = async (
    table: string,
    columns: string,
    key: string,
  ): Promise<Row[]> => {
    if (!pagedIds) return fetchAll(table, columns);
    if (!pagedIds.length) return [];
    const { data, error } = await serviceClient()
      .from(table)
      .select(columns)
      .in(key, pagedIds);
    if (error) throw new Error(`Failed to read paged ${table}: ${error.message}`);
    return (data ?? []) as unknown as Row[];
  };
  const userRows = async (table: string, userColumn = 'user_id'): Promise<Row[]> => {
    if (!viewerId) return [];
    const { data, error } = await serviceClient()
      .from(table)
      .select('*')
      .eq(userColumn, viewerId);
    if (error) throw new Error(`Failed to read ${table}: ${error.message}`);
    return (data ?? []) as Row[];
  };
  const [
    profileRows,
    staffRows,
    artistRows,
    socialRows,
    albumRows,
    trackRows,
    trackMoodRows,
    audioRows,
    genreRows,
    moodRows,
    playlistRows,
    playlistTrackRows,
    likeRows,
    artistFollowRows,
    playlistFollowRows,
    commentRows,
    notificationRows,
    preferenceRows,
    applicationRows,
    reportRows,
    verificationRows,
    featuredRows,
    auditRows,
    quotaRows,
    uploadEventRows,
    initialSessionRows,
    initialPlaybackRows,
  ] = await Promise.all([
    fetchAll('profiles', homeOnly ? 'id,handle,display_name' : '*'),
    homeOnly ? empty() : fetchAll('staff_roles'),
    fetchAll('artists'),
    homeOnly ? empty() : fetchAll('artist_social_links'),
    fetchAll('albums'),
    pageRows(
      'tracks',
      homeOnly
        ? 'id,artist_id,album_id,title,slug,description,genre_id,genre_ids,language_code,country_code,production_type,explicit,visibility,review_status,publish_status,release_at,duration_ms,artwork_key,artwork_accent,quality_label,qualified_plays,like_count,comment_count,created_at,updated_at'
        : '*',
      'id',
    ),
    pageRows('track_moods', '*', 'track_id'),
    pageRows('audio_assets', '*', 'track_id'),
    fetchAll('genres'),
    fetchAll('moods'),
    fetchAll('playlists'),
    fetchAll('playlist_tracks'),
    homeOnly ? userRows('likes') : fetchAll('likes'),
    // Home recommendations only need the current listener's followed artists.
    // Loading the entire artist_follows table grows with every Oddio account.
    homeOnly ? userRows('artist_follows') : fetchAll('artist_follows'),
    homeOnly ? empty() : fetchAll('playlist_follows'),
    homeOnly ? empty() : fetchAll('comments'),
    homeOnly ? empty() : fetchAll('notifications'),
    homeOnly ? empty() : fetchAll('notification_preferences'),
    homeOnly ? empty() : fetchAll('artist_applications'),
    homeOnly ? empty() : fetchAll('reports'),
    homeOnly ? empty() : fetchAll('verification_requests'),
    fetchAll('featured_slots'),
    homeOnly ? empty() : fetchAll('audit_logs'),
    homeOnly ? empty() : fetchAll('upload_quotas'),
    homeOnly ? empty() : fetchAll('upload_events'),
    homeOnly ? empty() : fetchAll('playback_sessions'),
    homeOnly ? empty() : fetchAll('playback_events'),
  ]);

  let sessionRows = initialSessionRows;
  let playbackRows = initialPlaybackRows;

  // Recent personalized listening only: never load every listener's playback
  // events on a public homepage. The latest 150 sessions provide sufficient
  // recent-history context without scanning the entire event table.
  if (homeOnly && viewerId) {
    const { data: sessions, error: sessionError } = await serviceClient()
      .from('playback_sessions')
      .select('*')
      .eq('user_id', viewerId)
      .order('started_at', { ascending: false })
      .limit(150);
    if (sessionError)
      throw new Error(`Failed to read playback sessions: ${sessionError.message}`);
    sessionRows = (sessions ?? []) as Row[];
    const sessionIds = sessionRows.map((row) => text(row.id)).filter(Boolean);
    if (sessionIds.length) {
      const { data: events, error: eventError } = await serviceClient()
        .from('playback_events')
        .select('*')
        .in('session_id', sessionIds)
        .order('occurred_at', { ascending: false })
        .limit(600);
      if (eventError)
        throw new Error(`Failed to read listening history: ${eventError.message}`);
      playbackRows = (events ?? []) as Row[];
    }
  }

  const rolesByUser = groupBy(staffRows, (row) => text(row.user_id));
  const nameById = new Map(profileRows.map((row) => [text(row.id), row]));

  const users: DemoUser[] = profileRows.map((row) => {
    const id = text(row.id);
    return {
      id,
      email: '',
      passwordHash: '',
      handle: text(row.handle),
      displayName: text(row.display_name, text(row.handle)),
      avatarUrl: text(row.avatar_key),
      locale: text(row.locale) === 'ar' ? 'ar' : 'en',
      country: text(row.country),
      roles: (rolesByUser.get(id) ?? []).map(
        (roleRow) => text(roleRow.role) as DemoUser['roles'][number],
      ),
      createdAt: iso(row.created_at),
    };
  });

  const displayName = (userId: string) =>
    text(nameById.get(userId)?.display_name, text(nameById.get(userId)?.handle));

  const socialByArtist = groupBy(socialRows, (row) => text(row.artist_id));
  const artists: Artist[] = artistRows.map((row) => ({
    id: text(row.id),
    ownerUserId: text(row.owner_user_id),
    slug: text(row.slug),
    name: text(row.name),
    bio: text(row.bio),
    searchAliases: Array.isArray(row.search_aliases)
      ? (row.search_aliases as unknown[]).filter(
          (name): name is string => typeof name === 'string',
        )
      : [],
    avatarUrl: text(row.avatar_key),
    coverUrl: text(row.cover_key),
    accent: text(row.accent, '#9D5CFF'),
    featuredTrackId:
      typeof row.featured_track_id === 'string' ? row.featured_track_id : null,
    verificationStatus: text(
      row.verification_status,
      'not_requested',
    ) as Artist['verificationStatus'],
    socialLinks: (socialByArtist.get(text(row.id)) ?? [])
      .map((link) => ({
        platform: text(link.platform),
        url: text(link.url),
        sortOrder: num(link.sort_order),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder),
    createdAt: iso(row.created_at),
  }));

  const albums: Album[] = albumRows.map((row) => ({
    id: text(row.id),
    artistId: text(row.artist_id),
    title: text(row.title),
    description: text(row.description),
    artworkUrl: text(row.artwork_key),
    releaseAt: iso(row.release_at),
    status: text(row.status, 'unpublished') as Album['status'],
    visibility: text(row.visibility, 'public') as Album['visibility'],
  }));

  const moodsByTrack = groupBy(trackMoodRows, (row) => text(row.track_id));
  const assetsByTrack = groupBy(audioRows, (row) => text(row.track_id));

  const tracks: Track[] = trackRows.map((row) => {
    const id = text(row.id);
    const assets = (assetsByTrack.get(id) ?? []).map(audioAsset);
    const playable =
      assets.find(
        (asset) => asset.kind === 'rendition' && asset.processingStatus === 'ready',
      ) ??
      assets.find((asset) => asset.processingStatus === 'ready') ??
      // Keep the uploaded master visible to staff while transcoding is queued.
      // Public playback still requires a ready rendition in /api/stream.
      assets.find((asset) => asset.kind === 'original') ??
      null;
    return {
      id,
      artistId: text(row.artist_id),
      albumId: typeof row.album_id === 'string' ? row.album_id : null,
      title: text(row.title),
      slug: text(row.slug),
      description: text(row.description),
      genreId: text(row.genre_id),
      genreIds:
        Array.isArray(row.genre_ids) && row.genre_ids.length
          ? (row.genre_ids as string[])
          : [text(row.genre_id)],
      moodIds: (moodsByTrack.get(id) ?? []).map((mood) => text(mood.mood_id)),
      languageCode: text(row.language_code, 'en'),
      countryCode: text(row.country_code),
      productionType: text(row.production_type, 'fully_ai') as Track['productionType'],
      aiTools: text(row.ai_tools),
      explicit: bool(row.explicit),
      visibility: text(row.visibility, 'public') as Track['visibility'],
      reviewStatus: text(row.review_status, 'draft') as Track['reviewStatus'],
      publishStatus: text(row.publish_status, 'unpublished') as Track['publishStatus'],
      releaseAt: iso(row.release_at),
      durationMs: num(row.duration_ms),
      lyrics: text(row.lyrics),
      credits: text(row.credits),
      artwork: {
        url: text(row.artwork_key),
        accent: text(row.artwork_accent, '#9D5CFF'),
      },
      audioUrl: '',
      audio: playable,
      // Keep pending artist-only classifier suggestions out of public APIs.
      // Only descriptive, validated measurement fields enter the catalog.
      audioFeatures:
        row.audio_features &&
        typeof row.audio_features === 'object' &&
        !Array.isArray(row.audio_features)
          ? {
              schemaVersion: num((row.audio_features as Row).schemaVersion),
              tempoBpm:
                typeof (row.audio_features as Row).tempoBpm === 'number'
                  ? num((row.audio_features as Row).tempoBpm)
                  : null,
              tempoConfidence: num((row.audio_features as Row).tempoConfidence),
              rmsDbfs:
                typeof (row.audio_features as Row).rmsDbfs === 'number'
                  ? num((row.audio_features as Row).rmsDbfs)
                  : null,
              peakDbfs:
                typeof (row.audio_features as Row).peakDbfs === 'number'
                  ? num((row.audio_features as Row).peakDbfs)
                  : null,
              analyzedSeconds: num((row.audio_features as Row).analyzedSeconds),
            }
          : null,
      qualityLabel: text(row.quality_label, 'standard'),
      qualifiedPlays: num(row.qualified_plays),
      likeCount: num(row.like_count),
      commentCount: num(row.comment_count),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
    };
  });

  const genres: Genre[] = genreRows.map((row) => ({
    id: text(row.id),
    slug: text(row.slug),
    labelEn: text(row.label_en),
    labelAr: text(row.label_ar),
    active: bool(row.active, true),
  }));

  const moods: Mood[] = moodRows.map((row) => ({
    id: text(row.id),
    slug: text(row.slug),
    labelEn: text(row.label_en),
    labelAr: text(row.label_ar),
    active: bool(row.active, true),
  }));

  const trackIdsByPlaylist = groupBy(playlistTrackRows, (row) => text(row.playlist_id));
  const playlists: Playlist[] = playlistRows.map((row) => {
    const id = text(row.id);
    const ownerId = text(row.owner_id);
    return {
      id,
      ownerId,
      ownerName: displayName(ownerId),
      title: text(row.title),
      description: text(row.description),
      visibility: text(row.visibility, 'public') as Playlist['visibility'],
      coverUrl: text(row.cover_key),
      trackIds: (trackIdsByPlaylist.get(id) ?? [])
        .slice()
        .sort((a, b) => num(a.position) - num(b.position))
        .map((entry) => text(entry.track_id)),
      followers: num(row.follower_count),
      createdAt: iso(row.created_at),
    };
  });

  const likes: LikeRecord[] = likeRows.map((row) => ({
    userId: text(row.user_id),
    trackId: text(row.track_id),
    createdAt: iso(row.created_at),
  }));

  const artistFollows: FollowRecord[] = artistFollowRows.map((row) => ({
    userId: text(row.user_id),
    artistId: text(row.artist_id),
    createdAt: iso(row.created_at),
  }));

  const playlistFollows: PlaylistFollowRecord[] = playlistFollowRows.map((row) => ({
    userId: text(row.user_id),
    playlistId: text(row.playlist_id),
    createdAt: iso(row.created_at),
  }));

  const comments: Comment[] = commentRows.map((row) => ({
    id: text(row.id),
    userId: text(row.user_id),
    userName: displayName(text(row.user_id)),
    trackId: text(row.track_id),
    body: text(row.body),
    timestampSeconds: row.timestamp_seconds == null ? null : num(row.timestamp_seconds),
    status: text(row.status, 'visible') as Comment['status'],
    createdAt: iso(row.created_at),
  }));

  const notifications: Notification[] = notificationRows.map((row) => ({
    id: text(row.id),
    userId: text(row.user_id),
    type: text(row.type, 'system') as Notification['type'],
    title: text(row.title),
    body: text(row.body),
    payload:
      row.payload && typeof row.payload === 'object'
        ? (row.payload as Record<string, unknown>)
        : undefined,
    readAt: typeof row.read_at === 'string' ? row.read_at : null,
    createdAt: iso(row.created_at),
  }));

  const notificationPreferences: NotificationPreferenceRecord[] = preferenceRows.map(
    (row) => ({
      userId: text(row.user_id),
      releaseAlerts: bool(row.release_alerts, true),
      emailOptIn: bool(row.email_opt_in),
      pushOptIn: bool(row.push_opt_in),
    }),
  );

  const applications = applicationRows.map((row) => ({
    id: text(row.id),
    applicantId: text(row.applicant_id),
    applicantName: displayName(text(row.applicant_id)),
    displayName: text(row.display_name),
    description: text(row.description),
    portfolioUrl: text(row.portfolio_url),
    contactEmail: text(row.contact_email),
    rightsDeclared: bool(row.rights_declared),
    status: text(row.status, 'submitted') as DemoDb['applications'][number]['status'],
    reviewNotes: text(row.review_notes),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  }));

  const trackTitle = new Map(tracks.map((track) => [track.id, track.title]));
  const artistName = new Map(artists.map((artist) => [artist.id, artist.name]));
  const reportTargetLabel = (targetType: string, targetId: string) => {
    if (targetType === 'track') return trackTitle.get(targetId) ?? '';
    if (targetType === 'artist') return artistName.get(targetId) ?? '';
    return '';
  };

  const reports: Report[] = reportRows.map((row) => {
    const targetType = text(row.target_type, 'track') as Report['targetType'];
    const targetId = text(row.target_id);
    return {
      id: text(row.id),
      reporterId: text(row.reporter_id),
      reporterName: displayName(text(row.reporter_id)),
      targetType,
      targetId,
      targetLabel: reportTargetLabel(targetType, targetId),
      reason: text(row.reason, 'other') as Report['reason'],
      details: text(row.details),
      status: text(row.status, 'open') as Report['status'],
      resolution: text(row.resolution),
      createdAt: iso(row.created_at),
    };
  });

  const verificationRequests: VerificationRequestRecord[] = verificationRows.map(
    (row) => ({
      id: text(row.id),
      artistId: text(row.artist_id),
      requesterId: text(row.requester_id),
      evidence: text(row.evidence),
      status: text(row.status, 'pending') as VerificationRequestRecord['status'],
      reviewerId: typeof row.reviewer_id === 'string' ? row.reviewer_id : null,
      createdAt: iso(row.created_at),
    }),
  );

  const featuredSlots: FeaturedSlotRecord[] = featuredRows.map((row) => ({
    id: text(row.id),
    slot: text(row.slot),
    entityType: text(row.entity_type, 'track') as FeaturedSlotRecord['entityType'],
    entityId: text(row.entity_id),
    rank: num(row.rank),
    startAt: typeof row.start_at === 'string' ? row.start_at : null,
    endAt: typeof row.end_at === 'string' ? row.end_at : null,
  }));

  const auditLogs = auditRows.map((row) => ({
    id: text(row.id),
    actorId: text(row.actor_id),
    actorName: displayName(text(row.actor_id)),
    action: text(row.action),
    entityType: text(row.entity_type),
    entityId: text(row.entity_id),
    createdAt: iso(row.created_at),
  }));

  const quotaLimits: QuotaLimitRecord[] = quotaRows.map((row) => ({
    ownerId: text(row.owner_id),
    dailyLimit: num(row.daily_limit, 5),
    changedBy: typeof row.changed_by === 'string' ? row.changed_by : null,
    changedAt: iso(row.changed_at),
  }));

  const uploadEvents: UploadEventRecord[] = uploadEventRows.map((row) => ({
    id: text(row.id),
    userId: text(row.user_id),
    trackId: text(row.track_id),
    countedDateUtc: text(row.counted_date_utc).slice(0, 10),
    status: text(row.status, 'counted') as UploadEventRecord['status'],
    idempotencyKey: text(row.idempotency_key),
    createdAt: iso(row.created_at),
  }));

  const playbackSessions: PlaybackSessionRecord[] = sessionRows.map((row) => ({
    id: text(row.id),
    userId: typeof row.user_id === 'string' ? row.user_id : null,
    anonymousSessionHash:
      typeof row.anonymous_session_hash === 'string' ? row.anonymous_session_hash : null,
    startedAt: iso(row.started_at),
    lastSeenAt: iso(row.last_seen_at),
  }));

  const playbackEvents: PlaybackEventRecord[] = playbackRows.map((row) => ({
    id: text(row.id),
    sessionId: text(row.session_id),
    trackId: text(row.track_id),
    eventType: text(row.event_type, 'start'),
    audibleMs: num(row.audible_ms),
    qualified: bool(row.qualified),
    occurredAt: iso(row.occurred_at),
    requestId: text(row.request_id),
  }));

  const history = buildQualifiedListeningHistory(playbackSessions, playbackEvents);

  return {
    version: 2,
    users,
    artists,
    albums,
    tracks,
    genres,
    moods,
    playlists,
    likes,
    artistFollows,
    playlistFollows,
    comments,
    notifications,
    notificationPreferences,
    applications,
    reports,
    verificationRequests,
    featuredSlots,
    auditLogs,
    quotaLimits,
    uploadEvents,
    playbackSessions,
    playbackEvents,
    history,
  };
}

/**
 * React request-scoped memoization for public/detail page rendering.
 * This shares a single read between generateMetadata and the page without
 * caching user data across requests or changing mutation/write semantics.
 */
export const loadPageDbFromSupabase = cache(() => loadDbFromSupabase());

/* -------------------------------------------------------------------------- */
/* Persistence                                                                */
/* -------------------------------------------------------------------------- */

interface CollectionSpec {
  table: string;
  /** Primary-key columns, in the order used to build the row key. */
  pk: string[];
  rows: (db: DemoDb) => Array<{ id?: string } & Row>;
  toRow: (entity: Row) => Row;
  /** Collections whose links live in a join table. */
  after?: (
    client: SupabaseClient,
    changed: Row[],
    previous: Map<string, Row>,
  ) => Promise<void>;
}

function rowKey(row: Row, pk: string[]): string {
  return pk.map((column) => String(row[column] ?? '')).join('|');
}

function json(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/**
 * Writes the difference between two snapshots. Insert/update/delete are keyed by
 * primary key, so unrelated rows touched by the same transaction are untouched.
 */
export async function persistChanges(before: DemoDb, after: DemoDb): Promise<void> {
  const client = serviceClient();
  for (const spec of SPECS) {
    const previousEntities = new Map<string, Row>();
    const beforeRows = new Map<string, Row>();
    for (const entity of spec.rows(before)) {
      const row = spec.toRow(entity as Row);
      beforeRows.set(rowKey(row, spec.pk), row);
      previousEntities.set(rowKey(row, spec.pk), entity);
    }
    const afterRows = new Map<string, Row>();
    for (const entity of spec.rows(after)) {
      const row = spec.toRow(entity as Row);
      afterRows.set(rowKey(row, spec.pk), row);
    }

    const inserts: Row[] = [];
    const updates: Row[] = [];
    for (const [key, row] of afterRows) {
      const previous = beforeRows.get(key);
      if (!previous) inserts.push(row);
      else if (json(previous) !== json(row)) updates.push(row);
    }
    const deletes: Row[] = [];
    for (const [key, row] of beforeRows) {
      if (!afterRows.has(key)) deletes.push(row);
    }

    if (inserts.length > 0) {
      const { error } = await client.from(spec.table).insert(inserts);
      if (error) throw new Error(`Failed to insert ${spec.table}: ${error.message}`);
    }
    for (const row of updates) {
      const previous = beforeRows.get(rowKey(row, spec.pk))!;
      const patch = Object.fromEntries(
        Object.entries(row).filter(
          ([column, value]) =>
            !spec.pk.includes(column) && json(value) !== json(previous[column]),
        ),
      );
      if (!Object.keys(patch).length) continue;
      let query = client.from(spec.table).update(patch);
      for (const column of spec.pk) query = query.eq(column, String(row[column]));
      const { error } = await query;
      if (error) throw new Error(`Failed to update ${spec.table}: ${error.message}`);
    }

    if (deletes.length > 0) {
      if (spec.pk.length === 1) {
        const pk0 = spec.pk[0]!;
        const ids = deletes.map((row) => row[pk0] as string);
        const { error } = await client.from(spec.table).delete().in(pk0, ids);
        if (error)
          throw new Error(`Failed to delete from ${spec.table}: ${error.message}`);
      } else {
        for (const row of deletes) {
          let query = client.from(spec.table).delete();
          for (const column of spec.pk) {
            query = query.eq(column, String(row[column]));
          }
          const { error } = await query;
          if (error)
            throw new Error(`Failed to delete from ${spec.table}: ${error.message}`);
        }
      }
    }

    if (spec.after) {
      const entities = spec.rows(after).filter((entity) => {
        const previous = previousEntities.get(rowKey(spec.toRow(entity), spec.pk));
        return !previous || json(previous) !== json(entity);
      });
      if (entities.length) await spec.after(client, entities, previousEntities);
    }
  }
}

const SPECS: CollectionSpec[] = [
  {
    table: 'profiles',
    pk: ['id'],
    rows: (db) => db.users as unknown as Row[],
    toRow: (user) => ({
      id: user.id,
      handle: user.handle,
      display_name: user.displayName,
      avatar_key: user.avatarUrl,
      locale: user.locale,
      country: user.country,
    }),
    after: async (client, users, previous) => {
      for (const user of users) {
        if (json(previous.get(String(user.id))?.roles) === json(user.roles)) continue;
        const roles = Array.isArray(user.roles) ? (user.roles as string[]) : [];
        await client
          .from('staff_roles')
          .delete()
          .eq('user_id', user.id as string);
        if (roles.length > 0) {
          const { error } = await client
            .from('staff_roles')
            .insert(roles.map((role) => ({ user_id: user.id, role })));
          if (error) throw new Error(`Failed to write staff_roles: ${error.message}`);
        }
      }
    },
  },
  {
    table: 'artists',
    pk: ['id'],
    rows: (db) => db.artists as unknown as Row[],
    toRow: (artist) => ({
      id: artist.id,
      owner_user_id: artist.ownerUserId,
      slug: artist.slug,
      name: artist.name,
      bio: artist.bio,
      avatar_key: artist.avatarUrl,
      cover_key: artist.coverUrl,
      accent: artist.accent,
      featured_track_id: artist.featuredTrackId,
      verification_status: artist.verificationStatus,
    }),
    after: async (client, artists, previous) => {
      for (const artist of artists) {
        if (
          json(previous.get(String(artist.id))?.socialLinks) === json(artist.socialLinks)
        )
          continue;
        const links = Array.isArray(artist.socialLinks)
          ? (artist.socialLinks as Array<{
              platform: string;
              url: string;
              sortOrder: number;
            }>)
          : [];
        await client
          .from('artist_social_links')
          .delete()
          .eq('artist_id', artist.id as string);
        if (links.length > 0) {
          const { error } = await client.from('artist_social_links').insert(
            links.map((link) => ({
              artist_id: artist.id,
              platform: link.platform,
              url: link.url,
              sort_order: link.sortOrder,
            })),
          );
          if (error)
            throw new Error(`Failed to write artist_social_links: ${error.message}`);
        }
      }
    },
  },
  {
    table: 'albums',
    pk: ['id'],
    rows: (db) => db.albums as unknown as Row[],
    toRow: (album) => ({
      id: album.id,
      artist_id: album.artistId,
      title: album.title,
      description: album.description,
      artwork_key: album.artworkUrl,
      release_at: album.releaseAt,
      status: album.status,
      visibility: album.visibility,
    }),
  },
  {
    table: 'tracks',
    pk: ['id'],
    rows: (db) => db.tracks as unknown as Row[],
    toRow: (track) => ({
      id: track.id,
      artist_id: track.artistId,
      album_id: track.albumId,
      title: track.title,
      slug: track.slug,
      description: track.description,
      genre_id: track.genreId,
      genre_ids:
        Array.isArray(track.genreIds) && track.genreIds.length > 0
          ? track.genreIds
          : [track.genreId],
      language_code: track.languageCode,
      country_code: track.countryCode,
      production_type: track.productionType,
      ai_tools: track.aiTools,
      explicit: track.explicit,
      visibility: track.visibility,
      review_status: track.reviewStatus,
      publish_status: track.publishStatus,
      release_at: track.releaseAt,
      duration_ms: track.durationMs,
      lyrics: track.lyrics,
      credits: track.credits,
      artwork_key: (track.artwork as { url?: string } | undefined)?.url ?? '',
      artwork_accent:
        (track.artwork as { accent?: string } | undefined)?.accent ?? '#9D5CFF',
      quality_label: track.qualityLabel,
      qualified_plays: track.qualifiedPlays,
      like_count: track.likeCount,
      comment_count: track.commentCount,
      updated_at: track.updatedAt,
    }),
    after: async (client, tracks, previous) => {
      for (const track of tracks) {
        const trackId = track.id as string;
        const oldTrack = previous.get(trackId);
        if (!oldTrack || json(oldTrack.moodIds) !== json(track.moodIds)) {
          const moodIds = Array.isArray(track.moodIds) ? (track.moodIds as string[]) : [];
          await client.from('track_moods').delete().eq('track_id', trackId);
          if (moodIds.length > 0) {
            const { error } = await client
              .from('track_moods')
              .insert(moodIds.map((moodId) => ({ track_id: trackId, mood_id: moodId })));
            if (error) throw new Error(`Failed to write track_moods: ${error.message}`);
          }
        }
        const asset = track.audio as
          | {
              kind: 'original' | 'rendition';
              objectKey: string;
              format: string;
              bitrateKbps: number;
              sampleRate: number;
              channels: number;
              bytes: number;
              sha256: string;
              processingStatus: string;
            }
          | null
          | undefined;
        if (asset && (!oldTrack || json(oldTrack.audio) !== json(asset))) {
          const { error } = await client.from('audio_assets').upsert(
            {
              track_id: trackId,
              kind: asset.kind,
              object_key: asset.objectKey,
              format: asset.format,
              bitrate_kbps: asset.bitrateKbps,
              sample_rate: asset.sampleRate,
              channels: asset.channels,
              bytes: asset.bytes,
              sha256: asset.sha256,
              processing_status: asset.processingStatus,
            },
            { onConflict: 'track_id,kind,sha256' },
          );
          if (error) throw new Error(`Failed to write audio_assets: ${error.message}`);
        }
      }
    },
  },
  {
    table: 'playlists',
    pk: ['id'],
    rows: (db) => db.playlists as unknown as Row[],
    toRow: (playlist) => ({
      id: playlist.id,
      owner_id: playlist.ownerId,
      title: playlist.title,
      description: playlist.description,
      visibility: playlist.visibility,
      cover_key: playlist.coverUrl,
      follower_count: playlist.followers,
    }),
    after: async (client, playlists, previous) => {
      for (const playlist of playlists) {
        if (json(previous.get(String(playlist.id))?.trackIds) === json(playlist.trackIds))
          continue;
        const trackIds = Array.isArray(playlist.trackIds)
          ? (playlist.trackIds as string[])
          : [];
        await client
          .from('playlist_tracks')
          .delete()
          .eq('playlist_id', playlist.id as string);
        if (trackIds.length > 0) {
          const { error } = await client.from('playlist_tracks').insert(
            trackIds.map((trackId, index) => ({
              playlist_id: playlist.id,
              track_id: trackId,
              position: index,
            })),
          );
          if (error) throw new Error(`Failed to write playlist_tracks: ${error.message}`);
        }
      }
    },
  },
  {
    table: 'likes',
    pk: ['user_id', 'track_id'],
    rows: (db) =>
      db.likes.map((like) => ({
        user_id: like.userId,
        track_id: like.trackId,
        created_at: like.createdAt,
      })),
    toRow: (like) => like,
  },
  {
    table: 'artist_follows',
    pk: ['user_id', 'artist_id'],
    rows: (db) =>
      db.artistFollows.map((follow) => ({
        user_id: follow.userId,
        artist_id: follow.artistId,
        created_at: follow.createdAt,
      })),
    toRow: (follow) => follow,
  },
  {
    table: 'playlist_follows',
    pk: ['user_id', 'playlist_id'],
    rows: (db) =>
      db.playlistFollows.map((follow) => ({
        user_id: follow.userId,
        playlist_id: follow.playlistId,
        created_at: follow.createdAt,
      })),
    toRow: (follow) => follow,
  },
  {
    table: 'comments',
    pk: ['id'],
    rows: (db) => db.comments as unknown as Row[],
    toRow: (comment) => ({
      id: comment.id,
      user_id: comment.userId,
      track_id: comment.trackId,
      body: comment.body,
      timestamp_seconds: comment.timestampSeconds ?? null,
      status: comment.status,
    }),
  },
  {
    table: 'notifications',
    pk: ['id'],
    rows: (db) => db.notifications as unknown as Row[],
    toRow: (notification) => ({
      id: notification.id,
      user_id: notification.userId,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      payload: notification.payload ?? {},
      read_at: notification.readAt,
    }),
  },
  {
    table: 'notification_preferences',
    pk: ['user_id'],
    rows: (db) =>
      db.notificationPreferences.map((preference) => ({
        user_id: preference.userId,
        release_alerts: preference.releaseAlerts,
        email_opt_in: preference.emailOptIn,
        push_opt_in: preference.pushOptIn,
      })),
    toRow: (preference) => preference,
  },
  {
    table: 'artist_applications',
    pk: ['id'],
    rows: (db) => db.applications as unknown as Row[],
    toRow: (application) => ({
      id: application.id,
      applicant_id: application.applicantId,
      display_name: application.displayName,
      description: application.description,
      portfolio_url: application.portfolioUrl,
      contact_email: application.contactEmail,
      rights_declared: application.rightsDeclared,
      status: application.status,
      review_notes: application.reviewNotes,
      updated_at: application.updatedAt,
    }),
  },
  {
    table: 'reports',
    pk: ['id'],
    rows: (db) => db.reports as unknown as Row[],
    toRow: (report) => ({
      id: report.id,
      reporter_id: report.reporterId,
      target_type: report.targetType,
      target_id: report.targetId,
      reason: report.reason,
      details: report.details,
      status: report.status,
      resolution: report.resolution,
    }),
  },
  {
    table: 'verification_requests',
    pk: ['id'],
    rows: (db) => db.verificationRequests as unknown as Row[],
    toRow: (request) => ({
      id: request.id,
      artist_id: request.artistId,
      requester_id: request.requesterId,
      evidence: request.evidence,
      status: request.status,
      reviewer_id: request.reviewerId,
    }),
  },
  {
    table: 'featured_slots',
    pk: ['id'],
    rows: (db) => db.featuredSlots as unknown as Row[],
    toRow: (slot) => ({
      id: slot.id,
      slot: slot.slot,
      entity_type: slot.entityType,
      entity_id: slot.entityId,
      rank: slot.rank,
      start_at: slot.startAt ?? null,
      end_at: slot.endAt ?? null,
    }),
  },
  {
    table: 'audit_logs',
    pk: ['id'],
    rows: (db) => db.auditLogs as unknown as Row[],
    toRow: (entry) => ({
      id: entry.id,
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      created_at: entry.createdAt,
    }),
  },
  {
    table: 'upload_quotas',
    pk: ['owner_id'],
    rows: (db) =>
      db.quotaLimits.map((quota) => ({
        owner_id: quota.ownerId,
        daily_limit: quota.dailyLimit,
        changed_by: quota.changedBy,
        changed_at: quota.changedAt,
      })),
    toRow: (quota) => quota,
  },
  {
    table: 'upload_events',
    pk: ['id'],
    rows: (db) =>
      db.uploadEvents.map((event) => ({
        id: event.id,
        user_id: event.userId,
        track_id: event.trackId,
        counted_date_utc: event.countedDateUtc,
        status: event.status,
        idempotency_key: event.idempotencyKey,
        created_at: event.createdAt,
      })),
    toRow: (event) => event,
  },
  {
    table: 'playback_sessions',
    pk: ['id'],
    rows: (db) =>
      db.playbackSessions.map((session) => ({
        id: session.id,
        user_id: session.userId,
        anonymous_session_hash: session.anonymousSessionHash,
        started_at: session.startedAt,
        last_seen_at: session.lastSeenAt,
      })),
    toRow: (session) => session,
  },
  {
    table: 'playback_events',
    pk: ['id'],
    rows: (db) =>
      db.playbackEvents.map((event) => ({
        id: event.id,
        session_id: event.sessionId,
        track_id: event.trackId,
        event_type: event.eventType,
        audible_ms: event.audibleMs,
        qualified: event.qualified,
        occurred_at: event.occurredAt,
        request_id: event.requestId,
      })),
    toRow: (event) => event,
  },
];
