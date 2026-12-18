import { z } from 'zod';
import { getViewer } from '@/lib/auth/session';
import { readRuntimeDb } from '@/lib/data/runtime-store';
import { filterMusicDb, getContentLanguagePreference } from '@/lib/content-language';
import {
  getArtistPage,
  getAlbumPage,
  getGenrePage,
  getMoodPage,
  listableTracks,
} from '@/lib/data/queries';
import { buildSoundspace } from '@/lib/soundspace';
import { jsonOk, jsonError } from '@/lib/api-helpers';
import { AppError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({
  kind: z
    .enum(['directory', 'artist', 'album', 'genre', 'mood', 'soundspace', 'charts'])
    .default('directory'),
  id: z.string().max(160).default(''),
  mood: z.enum(['all', 'calm', 'energy', 'night', 'nostalgia']).default('all'),
  discovery: z.enum(['familiar', 'balanced', 'surprise']).default('balanced'),
});
export async function GET(request: Request) {
  try {
    const query = schema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const viewer = await getViewer();
    const db = filterMusicDb(await readRuntimeDb(), await getContentLanguagePreference());
    const tracks = listableTracks(db, viewer);
    const artistIds = new Set(tracks.map((t) => t.artistId));
    const albumIds = new Set(tracks.map((t) => t.albumId).filter(Boolean));
    let data: unknown;
    switch (query.kind) {
      case 'directory':
        data = {
          artists: db.artists
            .filter((a) => artistIds.has(a.id))
            .map((a) => ({ id: a.id, slug: a.slug, name: a.name })),
          albums: db.albums
            .filter(
              (a) =>
                albumIds.has(a.id) &&
                a.status === 'published' &&
                a.visibility === 'public' &&
                Date.parse(a.releaseAt) <= Date.now(),
            )
            .map((a) => ({ id: a.id, title: a.title, artworkUrl: a.artworkUrl })),
          genres: db.genres.filter((g) => g.active),
          moods: db.moods.filter((m) => m.active),
        };
        break;
      case 'artist': {
        const page = getArtistPage(db, viewer, query.id);
        if (page)
          data = {
            artist: {
              id: page.artist.id,
              slug: page.artist.slug,
              name: page.artist.name,
              bio: page.artist.bio,
            },
            tracks: page.tracks.filter((t) => t.access.listable),
            albums: page.albums,
            followerCount: page.followerCount,
            isFollowing: page.isFollowing,
          };
        break;
      }
      case 'album': {
        const page = getAlbumPage(db, viewer, query.id);
        if (page && page.album.visibility === 'public' && albumIds.has(page.album.id))
          data = {
            album: page.album,
            artist: { name: page.artist.name, slug: page.artist.slug },
            tracks: page.tracks.filter((t) => t.access.listable),
          };
        break;
      }
      case 'genre':
        data = getGenrePage(db, viewer, query.id);
        break;
      case 'mood':
        data = getMoodPage(db, viewer, query.id);
        break;
      case 'soundspace':
        data = { picks: buildSoundspace(tracks, query.mood, query.discovery) };
        break;
      case 'charts':
        data = {
          tracks: [...tracks]
            .sort(
              (a, b) => b.qualifiedPlays - a.qualifiedPlays || a.id.localeCompare(b.id),
            )
            .slice(0, 50),
        };
        break;
    }
    if (!data) throw new AppError('not_found', 'Collection not found', 404);
    const response = jsonOk(data);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
