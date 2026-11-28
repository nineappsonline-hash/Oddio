import { searchQuery } from '@ai-music/contracts';
import {
  filterMusicDb,
  filterPodcastCatalog,
  getContentLanguagePreference,
} from '@/lib/content-language';
import { getViewer } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { searchCatalog } from '@/lib/data/queries';
import { projectSearchSuggestions } from '@/lib/search-suggestions';
import { getPodcastCatalog } from '@/lib/podcasts/catalog';
import { projectPodcastSearchSuggestions } from '@/lib/podcast-search-suggestions';
import { demoMode } from '@/lib/env';
import { jsonError, jsonOk } from '@/lib/api-helpers';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const q = (params.get('q') ?? '').trim();
    if (q.length < 2) return jsonOk({ tracks: [], artists: [], shows: [], episodes: [] });
    const query = searchQuery.parse({ q, sort: 'relevant', limit: 5 });
    const [viewer, preference, dbSource, podcastCatalog] = await Promise.all([
      getViewer(),
      getContentLanguagePreference(),
      demoMode ? Promise.resolve(readDb()) : loadDbFromSupabase(),
      getPodcastCatalog(),
    ]);
    const db = filterMusicDb(dbSource, preference);
    const visiblePodcasts = filterPodcastCatalog(podcastCatalog, preference);
    // SearchCatalog and the public podcast catalog enforce visibility and
    // release rules before suggestions are projected.
    const result = searchCatalog(db, viewer, query);
    return jsonOk({
      ...projectSearchSuggestions(result),
      ...projectPodcastSearchSuggestions(visiblePodcasts, q),
    });
  } catch (error) {
    return jsonError(error);
  }
}
