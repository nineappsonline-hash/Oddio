import type { PodcastCatalog } from '@/lib/podcasts/catalog';
import { matchesMusicSearch, searchRelevanceScore, searchWords } from '@/lib/music-search';

export interface PodcastSearchSuggestions {
  shows: Array<{ id: string; slug: string; title: string; author: string }>;
  episodes: Array<{
    id: string;
    title: string;
    showTitle: string;
    showSlug: string;
  }>;
}

/**
 * Project a bounded search result from the public podcast catalog.
 * The catalog has already filtered unpublished shows, future episodes and
 * episodes belonging to an unpublished show. Do not query draft tables here.
 */
export function projectPodcastSearchSuggestions(
  catalog: PodcastCatalog,
  query: string,
): PodcastSearchSuggestions {
  const words = searchWords(query);
  if (!words.length) return { shows: [], episodes: [] };
  const shows = catalog.shows
    .filter((show) =>
      matchesMusicSearch(
        [show.title, show.author, show.description].join(' '),
        words,
      ),
    )
    .sort(
      (a, b) =>
        searchRelevanceScore(query, b.title, b.author, b.description) -
          searchRelevanceScore(query, a.title, a.author, a.description) ||
        a.title.localeCompare(b.title),
    )
    .slice(0, 3)
    .map(({ id, slug, title, author }) => ({ id, slug, title, author }));

  const byShowId = new Map(catalog.shows.map((show) => [show.id, show]));
  const episodes = catalog.episodes
    .flatMap((episode) => {
      const show = byShowId.get(episode.showId);
      if (!show) return [];
      if (
        !matchesMusicSearch(
          [episode.title, episode.description, show.title, show.author].join(' '),
          words,
        )
      )
        return [];
      return [
        {
          id: episode.id,
          title: episode.title,
          showTitle: show.title,
          showSlug: show.slug,
          score: searchRelevanceScore(
            query,
            episode.title,
            show.title,
            episode.description,
          ),
          publishedAt: episode.publishedAt,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.publishedAt.localeCompare(a.publishedAt) ||
        a.title.localeCompare(b.title),
    )
    .slice(0, 3)
    .map(({ id, title, showTitle, showSlug }) => ({
      id,
      title,
      showTitle,
      showSlug,
    }));
  return { shows, episodes };
}
