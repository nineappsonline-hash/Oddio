'use client';

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiRequest } from '@/lib/client-api';
import { nextSuggestionFocusIndex } from '@/lib/suggestion-keyboard';
import { Clock3, Search, X } from 'lucide-react';
import {
  addRecentMusicSearch,
  sanitizeRecentMusicSearches,
  MAX_MUSIC_QUERY_LENGTH,
} from '@/lib/recent-music-searches';

type SuggestionTrack = { id: string; title: string; slug: string; artistName: string };
type SuggestionArtist = { id: string; name: string; slug: string };
type SuggestionShow = { id: string; slug: string; title: string; author: string };
type SuggestionEpisode = {
  id: string;
  title: string;
  showTitle: string;
  showSlug: string;
};
type Suggestions = {
  tracks: SuggestionTrack[];
  artists: SuggestionArtist[];
  shows: SuggestionShow[];
  episodes: SuggestionEpisode[];
};
const EMPTY_SUGGESTIONS: Suggestions = {
  tracks: [],
  artists: [],
  shows: [],
  episodes: [],
};

export function SearchExperience({
  locale,
  initialQuery,
  userId,
  placeholder,
  searchLabel,
}: {
  locale: 'ar' | 'en';
  initialQuery: string;
  userId: string | null;
  placeholder: string;
  searchLabel: string;
}) {
  const router = useRouter();
  const ar = locale === 'ar';
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const storageKey = `oddio-recent-searches:${userId || 'guest'}`;
  const [query, setQuery] = useState(initialQuery);
  const [recent, setRecent] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestions>(EMPTY_SUGGESTIONS);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState(false);

  const suggestionLinks = () =>
    Array.from(
      suggestionRef.current?.querySelectorAll<HTMLAnchorElement>(
        'a[data-suggestion-link]',
      ) ?? [],
    );

  const onSuggestionKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setFocused(false);
      inputRef.current?.blur();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const links = suggestionLinks();
    const index = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (index < 0) return;
    event.preventDefault();
    const next = nextSuggestionFocusIndex(
      index,
      event.key === 'ArrowDown' ? 'down' : 'up',
      links.length,
    );
    if (next < 0) inputRef.current?.focus();
    else links[next]?.focus();
  };

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const store = userId ? window.localStorage : window.sessionStorage;
    try {
      const saved: unknown = JSON.parse(store.getItem(storageKey) ?? '[]');
      setRecent(sanitizeRecentMusicSearches(saved));
    } catch {
      setRecent([]);
    }
    setReady(true);
  }, [storageKey, userId]);

  useEffect(() => {
    if (!focused || query.trim().length < 2) {
      setSuggestions(EMPTY_SUGGESTIONS);
      setSuggestionLoading(false);
      setSuggestionError(false);
      return;
    }
    const controller = new AbortController();
    setSuggestionLoading(true);
    setSuggestionError(false);
    const timer = window.setTimeout(() => {
      apiRequest<Suggestions>(
        `/api/search/suggestions?q=${encodeURIComponent(query.trim())}`,
        { signal: controller.signal },
      )
        .then((items) => {
          if (!controller.signal.aborted) setSuggestions(items);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggestions(EMPTY_SUGGESTIONS);
            setSuggestionError(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSuggestionLoading(false);
        });
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, focused]);

  // Use the visual viewport rather than 100vh: the soft keyboard on mobile
  // takes part of the screen without reliably changing the layout viewport.
  // Positioning the suggestion panel out of the document flow also prevents
  // the filters/results jumping down every time search suggestions appear.
  useEffect(() => {
    if (!focused || query.trim().length < 2) return;
    const popup = suggestionRef.current;
    const form = formRef.current;
    if (!popup || !form) return;
    const updateHeight = () => {
      const viewport = window.visualViewport;
      const viewportBottom = viewport
        ? viewport.offsetTop + viewport.height
        : window.innerHeight;
      const bottom = form.getBoundingClientRect().bottom;
      const available = Math.max(96, viewportBottom - bottom - 12);
      popup.style.maxHeight = `${Math.min(400, available)}px`;
    };
    updateHeight();
    window.visualViewport?.addEventListener('resize', updateHeight);
    window.visualViewport?.addEventListener('scroll', updateHeight);
    window.addEventListener('resize', updateHeight);
    return () => {
      window.visualViewport?.removeEventListener('resize', updateHeight);
      window.visualViewport?.removeEventListener('scroll', updateHeight);
      window.removeEventListener('resize', updateHeight);
    };
  }, [focused, query]);

  // Slash focuses search unless a user is already typing in an editable field.
  // Escape returns focus to the page. Cmd/Ctrl+K is also supported.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest('input,textarea,select,[contenteditable="true"]');
      if (
        (event.key === '/' &&
          !typing &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey) ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')
      ) {
        event.preventDefault();
        inputRef.current?.focus();
      } else if (event.key === 'Escape' && document.activeElement === inputRef.current) {
        setFocused(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const saveRecent = (value: string) => {
    const clean = value.trim().slice(0, MAX_MUSIC_QUERY_LENGTH);
    if (!clean) return;
    const next = addRecentMusicSearch(clean, recent);
    setRecent(next);
    try {
      (userId ? window.localStorage : window.sessionStorage).setItem(
        storageKey,
        JSON.stringify(next),
      );
    } catch {
      // A browser that blocks storage should not block search.
    }
  };

  const openSearch = (value: string) => {
    const clean = value.trim().slice(0, MAX_MUSIC_QUERY_LENGTH);
    if (!clean) return;
    saveRecent(clean);
    setFocused(false);
    router.push(`/${locale}/search?q=${encodeURIComponent(clean)}`);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    openSearch(query);
  };

  const removeRecent = (value: string) => {
    const next = recent.filter((item) => item !== value);
    setRecent(next);
    try {
      (userId ? window.localStorage : window.sessionStorage).setItem(
        storageKey,
        JSON.stringify(next),
      );
    } catch {
      // Optional storage.
    }
  };

  return (
    <section
      aria-label={searchLabel}
      dir={ar ? 'rtl' : 'ltr'}
      className="relative mb-8 min-w-0 space-y-3"
    >
      <div className="relative">
        <form
          ref={formRef}
          role="search"
          method="get"
          action={`/${locale}/search`}
          onSubmit={submit}
          className="oddio-search-form flex min-w-0 gap-2"
        >
          <input
            ref={inputRef}
            type="search"
            dir="auto"
            name="q"
            maxLength={MAX_MUSIC_QUERY_LENGTH}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (suggestionRef.current?.contains(next)) return;
              // On mobile, focusing an anchor may briefly report relatedTarget=null.
              // Give taps time to activate before dismissing the suggestions.
              window.setTimeout(() => {
                const active = document.activeElement;
                if (
                  active !== inputRef.current &&
                  !suggestionRef.current?.contains(active)
                ) {
                  setFocused(false);
                }
              }, 180);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setFocused(false);
                inputRef.current?.blur();
              }
              if (event.key === 'ArrowDown' && suggestionLinks().length > 0) {
                event.preventDefault();
                suggestionLinks()[0]?.focus();
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
            enterKeyHint="search"
            aria-label={searchLabel}
            aria-controls="oddio-search-suggestions"
            aria-expanded={focused && query.trim().length >= 2}
            className="input oddio-search-input h-12 min-w-0 flex-1 text-base"
          />
          <button
            type="submit"
            disabled={!query.trim()}
            className="oddio-search-submit flex h-12 shrink-0 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-40 sm:px-6"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            {ar ? 'بحث' : 'Search'}
          </button>
        </form>
        {focused && query.trim().length >= 2 ? (
          <div
            id="oddio-search-suggestions"
            ref={suggestionRef}
            onKeyDown={onSuggestionKeys}
            onBlurCapture={(event) => {
              const next = event.relatedTarget as Node | null;
              if (event.currentTarget.contains(next) || next === inputRef.current) return;
              window.setTimeout(() => {
                const active = document.activeElement;
                if (
                  active !== inputRef.current &&
                  !suggestionRef.current?.contains(active)
                ) {
                  setFocused(false);
                }
              }, 180);
            }}
            aria-label={ar ? 'اقتراحات البحث' : 'Search suggestions'}
            className="absolute inset-x-0 top-[calc(100%+12px)] !mt-0 z-[70] min-w-0 overflow-y-auto overscroll-contain rounded-2xl border border-white/15 bg-[#141d22] p-2 shadow-[0_22px_50px_rgba(0,0,0,0.55)] sm:p-3"
          >
            {suggestionLoading ? (
              <p role="status" className="px-2 py-3 text-xs text-muted">
                {ar ? 'بندور على نتائج…' : 'Finding matches…'}
              </p>
            ) : suggestionError ? (
              <p role="status" className="px-2 py-3 text-xs text-muted">
                {ar
                  ? 'الاقتراحات مش متاحة حاليًا. تقدر تبحث بالطريقة العادية.'
                  : 'Suggestions unavailable. You can still search normally.'}
              </p>
            ) : suggestions.tracks.length === 0 &&
              suggestions.artists.length === 0 &&
              suggestions.shows.length === 0 &&
              suggestions.episodes.length === 0 ? (
              <p role="status" className="px-2 py-3 text-xs text-muted">
                {ar ? 'مفيش اقتراحات مطابقة.' : 'No matching suggestions.'}
              </p>
            ) : (
              <div className="space-y-3">
                {suggestions.tracks.length > 0 ? (
                  <div>
                    <h2 className="mb-1 px-2 text-xs font-semibold text-muted">
                      {ar ? 'أغاني' : 'Tracks'}
                    </h2>
                    <ul>
                      {suggestions.tracks.map((track) => (
                        <li key={track.id}>
                          <Link
                            href={`/${locale}/tracks/${track.id}-${track.slug}`}
                            data-suggestion-link
                            onClick={() => {
                              saveRecent(query);
                              setFocused(false);
                            }}
                            className="flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-ink hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            <span dir="auto" className="min-w-0 truncate font-semibold">
                              {track.title}
                            </span>
                            <span
                              dir="auto"
                              className="max-w-[35%] shrink-0 truncate text-xs text-muted"
                            >
                              {track.artistName}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {suggestions.shows.length > 0 ? (
                  <div>
                    <h2 className="mb-1 px-2 text-xs font-semibold text-muted">
                      {ar ? 'سلاسل البودكاست' : 'Podcast shows'}
                    </h2>
                    <ul>
                      {suggestions.shows.map((show) => (
                        <li key={show.id}>
                          <Link
                            href={`/${locale}/podcasts/shows/${show.slug}`}
                            data-suggestion-link
                            onClick={() => {
                              saveRecent(query);
                              setFocused(false);
                            }}
                            className="flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-ink hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            <span dir="auto" className="min-w-0 truncate font-semibold">
                              {show.title}
                            </span>
                            <span
                              dir="auto"
                              className="max-w-[35%] shrink-0 truncate text-xs text-muted"
                            >
                              {show.author}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {suggestions.episodes.length > 0 ? (
                  <div>
                    <h2 className="mb-1 px-2 text-xs font-semibold text-muted">
                      {ar ? 'حلقات البودكاست' : 'Podcast episodes'}
                    </h2>
                    <ul>
                      {suggestions.episodes.map((episode) => (
                        <li key={episode.id}>
                          <Link
                            href={`/${locale}/podcasts/episodes/${episode.id}`}
                            data-suggestion-link
                            onClick={() => {
                              saveRecent(query);
                              setFocused(false);
                            }}
                            className="flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-ink hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            <span dir="auto" className="min-w-0 truncate font-semibold">
                              {episode.title}
                            </span>
                            <span
                              dir="auto"
                              className="max-w-[35%] shrink-0 truncate text-xs text-muted"
                            >
                              {episode.showTitle}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {suggestions.artists.length > 0 ? (
                  <div>
                    <h2 className="mb-1 px-2 text-xs font-semibold text-muted">
                      {ar ? 'فنانين' : 'Artists'}
                    </h2>
                    <ul>
                      {suggestions.artists.map((artist) => (
                        <li key={artist.id}>
                          <Link
                            href={`/${locale}/artists/${artist.slug}`}
                            data-suggestion-link
                            onClick={() => {
                              saveRecent(query);
                              setFocused(false);
                            }}
                            className="block min-h-11 rounded-lg px-3 py-2 text-sm text-ink hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            {artist.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => openSearch(query)}
              className="mt-2 min-h-11 w-full rounded-xl border border-primary/30 px-3 text-start text-xs font-semibold text-primary hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              {ar
                ? `عرض كل نتائج «${query.trim()}»`
                : `See all results for “${query.trim()}”`}
            </button>
          </div>
        ) : null}
      </div>
      <p className="text-xs text-muted">
        {ar
          ? 'اضغط / أو Ctrl+K للبحث، واستخدم الأسهم للتنقل بين الاقتراحات.'
          : 'Press / or Ctrl+K to search. Use arrow keys to navigate suggestions.'}
      </p>
      {ready && recent.length > 0 ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-muted">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
              {ar ? 'عمليات البحث الأخيرة' : 'Recent searches'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setRecent([]);
                try {
                  (userId ? window.localStorage : window.sessionStorage).removeItem(
                    storageKey,
                  );
                } catch {
                  /* optional */
                }
              }}
              className="min-h-9 rounded-lg px-2 text-xs text-muted hover:text-ink"
            >
              {ar ? 'مسح السجل' : 'Clear history'}
            </button>
          </div>
          <ul className="flex flex-wrap gap-2">
            {recent.map((item) => (
              <li
                key={item}
                className="inline-flex min-w-0 items-center overflow-hidden rounded-full border border-white/15 bg-white/5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setQuery(item);
                    openSearch(item);
                  }}
                  className="min-h-10 max-w-[200px] truncate px-3 text-xs font-medium text-ink hover:text-primary"
                  title={item}
                >
                  {item}
                </button>
                <button
                  type="button"
                  onClick={() => removeRecent(item)}
                  aria-label={ar ? `امسح بحث ${item}` : `Remove search ${item}`}
                  className="grid h-10 w-9 place-items-center text-muted hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
