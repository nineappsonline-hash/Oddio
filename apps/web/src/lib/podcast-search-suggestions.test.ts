import { describe, expect, it } from 'vitest';
import type { PodcastCatalog } from '@/lib/podcasts/catalog';
import { projectPodcastSearchSuggestions } from './podcast-search-suggestions';

const catalog: PodcastCatalog = {
  categories: [],
  shows: [
    {
      id: 'show-1',
      slug: 'hawadeet',
      title: 'حواديت غامضة',
      description: 'قصص بالمصري',
      author: 'أحمد',
      artistId: null,
      language: 'ar',
      categoryId: 'stories',
      coverUrl: null,
      explicit: false,
    },
    {
      id: 'show-2',
      slug: 'future-tech',
      title: 'Future Technology',
      description: 'Innovation and science',
      author: 'Sara',
      artistId: null,
      language: 'en',
      categoryId: 'technology',
      coverUrl: null,
      explicit: false,
    },
  ],
  episodes: [
    {
      id: 'episode-1',
      showId: 'show-1',
      slug: 'story',
      title: 'حكاية غريبة',
      description: 'سر غامض',
      durationSeconds: 100,
      publishedAt: '2026-10-01T00:00:00.000Z',
      episodeNumber: 1,
      seasonNumber: 1,
      explicit: false,
    },
    {
      id: 'episode-2',
      showId: 'show-2',
      slug: 'future',
      title: 'Artificial Intelligence',
      description: 'AI explained',
      durationSeconds: 100,
      publishedAt: '2026-10-01T00:00:00.000Z',
      episodeNumber: 1,
      seasonNumber: 1,
      explicit: false,
    },
  ],
};

describe('podcast search suggestions', () => {
  it('matches Egyptian Arabic with normalized Arabic letters', () => {
    const result = projectPodcastSearchSuggestions(catalog, 'حكاية غريبه');
    expect(result.episodes.map((item) => item.id)).toEqual(['episode-1']);
    expect(result.shows).toEqual([]);
  });

  it('finds a published series and its episodes using a show name', () => {
    const result = projectPodcastSearchSuggestions(catalog, 'Future');
    expect(result.shows.map((item) => item.slug)).toEqual(['future-tech']);
    expect(result.episodes.map((item) => item.id)).toEqual(['episode-2']);
  });

  it('does not reveal episodes without a visible parent show', () => {
    const result = projectPodcastSearchSuggestions(
      {
        ...catalog,
        episodes: [
          ...catalog.episodes,
          { ...catalog.episodes[0]!, id: 'orphan', showId: 'unpublished-show' },
        ],
      },
      'حكاية',
    );
    expect(result.episodes.map((item) => item.id)).toEqual(['episode-1']);
  });

  it('does not suggest anything for an empty query', () => {
    expect(projectPodcastSearchSuggestions(catalog, '  ')).toEqual({
      shows: [],
      episodes: [],
    });
  });

  it('keeps the response minimal and bounded', () => {
    const result = projectPodcastSearchSuggestions(catalog, 'podcast');
    expect(result.shows.length).toBeLessThanOrEqual(3);
    expect(result.episodes.length).toBeLessThanOrEqual(3);
    expect(Object.keys(projectPodcastSearchSuggestions(catalog, 'future').shows[0]!)).toEqual([
      'id',
      'slug',
      'title',
      'author',
    ]);
  });
});
