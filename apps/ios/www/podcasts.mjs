import { t, language, countLabel } from './i18n.mjs';
import { request, assetUrl } from './api.mjs';
import { contentMenu } from './menu.mjs';
import { shareContent, shareButton } from './native.mjs';
import { playTrack } from './player.mjs';
export function createPodcasts({ root, status, node }) {
  let active = false,
    revision = 0,
    catalog,
    progress = new Map(),
    follows = new Set(),
    signedIn = false;
  const button = (label, fn) => {
    const el = node('button', t(label));
    el.type = 'button';
    el.addEventListener('click', async () => {
      el.disabled = true;
      try {
        await fn();
      } catch (e) {
        if (active) status.textContent = e.message;
      } finally {
        el.disabled = false;
      }
    });
    return el;
  };
  const art = (url) => {
    const box = node('div', '', 'art');
    try {
      const src = assetUrl(url);
      if (src) {
        const img = node('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        box.append(img);
      }
    } catch {}
    return box;
  };
  function leave() {
    active = false;
    revision++;
  }
  function episodeTrack(e) {
    const show = catalog.shows.find((s) => s.id === e.showId);
    const p = progress.get(e.id);
    return {
      id: e.id,
      title: e.title,
      artist: { name: show?.title || '' },
      artwork: { url: show?.coverUrl },
      podcast: true,
      durationMs: e.durationSeconds * 1000,
      resume:
        p && !p.completed
          ? Math.max(0, Math.min(p.seconds, e.durationSeconds || 86400))
          : 0,
    };
  }
  function episodes(label, items) {
    if (!items.length) return;
    root.append(node('h2', t(label)));
    const grid = node('div', '', 'grid');
    const queue = items.map(episodeTrack);
    for (const [i, e] of items.entries()) {
      const episode = queue[i],
        card = node('article', '', 'card');
      card.append(
        art(episode.artwork.url),
        node('strong', e.title),
        node('small', episode.artist.name),
        node(
          'small',
          countLabel(Math.floor(e.durationSeconds / 60), 'min') +
            ' · ' +
            countLabel(e.playCount ?? 0, 'listens'),
        ),
        button(episode.resume > 0 ? 'Resume' : 'Play', () => playTrack(episode, queue)),
      );
      const play = card.lastElementChild;
      play.classList.add('card-play');
      const row = node('div', '', 'card-controls');
      const show = catalog.shows.find((s) => s.id === e.showId);
      row.append(
        play,
        contentMenu(node, e.title, [
          { label: 'Share', run: () => shareContent('episode', e.id) },
          show ? { label: 'View series', run: () => showSeries(show) } : null,
        ]),
      );
      card.append(row);
      grid.append(card);
    }
    root.append(grid);
  }
  function shows(label, items) {
    if (!items.length) return;
    root.append(node('h2', t(label)));
    const grid = node('div', '', 'grid');
    for (const s of items) {
      const card = node('article', '', 'card');
      card.append(
        art(s.coverUrl),
        node('strong', s.title),
        node('small', s.author),
        button('View series', () => showSeries(s)),
      );
      grid.append(card);
    }
    root.append(grid);
  }
  function showSeries(s) {
    if (!active) return;
    root.replaceChildren();
    const cover = art(s.coverUrl);
    cover.classList.add('series-cover');
    root.append(
      button('Back to podcasts', () => render()),
      cover,
      node('h2', s.title),
      node('p', s.description),
      shareButton(node, 'series', s.slug, (message) => {
        status.textContent = message;
      }),
    );
    if (signedIn) {
      const follow = button(follows.has(s.id) ? 'Unfollow' : 'Follow', async () => {
        const result = await request(
          '/api/podcasts/follows',
          follows.has(s.id) ? 'DELETE' : 'POST',
          { showId: s.id },
        );
        if (result.following) follows.add(s.id);
        else follows.delete(s.id);
        follow.textContent = result.following ? t('Unfollow') : t('Follow');
      });
      root.append(follow);
    }
    episodes(
      'Episodes',
      catalog.episodes
        .filter((e) => e.showId === s.id)
        .sort(
          (a, b) =>
            (a.seasonNumber ?? 1) - (b.seasonNumber ?? 1) ||
            (a.episodeNumber ?? 999999) - (b.episodeNumber ?? 999999) ||
            a.publishedAt.localeCompare(b.publishedAt),
        ),
    );
  }
  function render(query = '', category = '') {
    if (!active || !catalog) return;
    root.replaceChildren();
    root.append(node('h2', t('Podcasts')));
    const form = node('form');
    const input = node('input');
    input.type = 'search';
    input.placeholder = t('Search shows and episodes');
    input.value = query;
    input.setAttribute('aria-label', t('Search podcasts'));
    const submit = node('button', t('Search'));
    form.append(input, submit);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      render(input.value.trim());
    });
    root.append(form);
    const q = query.toLowerCase();
    const visible = catalog.shows.filter((s) => !category || s.categoryId === category);
    const ids = new Set(visible.map((s) => s.id));
    const matching = visible.filter(
      (s) =>
        !q ||
        [s.title, s.author, s.description].some((v) =>
          String(v || '')
            .toLowerCase()
            .includes(q),
        ),
    );
    const ep = catalog.episodes.filter(
      (e) =>
        ids.has(e.showId) &&
        (!q ||
          [e.title, e.description].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(q),
          ) ||
          matching.some((s) => s.id === e.showId)),
    );
    if (!q && !category) {
      episodes(
        'Continue listening',
        catalog.episodes.filter(
          (e) =>
            progress.has(e.id) &&
            !progress.get(e.id).completed &&
            progress.get(e.id).seconds > 0,
        ),
      );
      shows(
        'Following',
        visible.filter((s) => follows.has(s.id)),
      );
      root.append(node('h2', t('Categories')));
      const cats = node('div', '', 'podcast-categories');
      for (const c of catalog.categories)
        cats.append(
          button(language() === 'ar' ? c.nameAr || c.nameEn : c.nameEn, () =>
            render('', c.id),
          ),
        );
      root.append(cats);
    }
    if (category) root.append(button('All categories', () => render()));
    shows('Podcast series', matching);
    episodes('Episodes', ep);
    if (!matching.length && !ep.length) root.append(node('p', t('No podcasts found.')));
  }
  async function open(target) {
    active = true;
    const token = ++revision;
    root.replaceChildren();
    status.textContent = t('Loading podcasts…');
    try {
      const data = await request('/api/podcasts/catalog');
      if (!active || token !== revision) return;
      catalog = data;
      progress = new Map();
      follows = new Set();
      signedIn = false;
      try {
        const user = await request('/api/auth/session');
        if (!active || token !== revision) return;
        if (user) {
          const [p, f] = await Promise.allSettled([
            request('/api/podcasts/progress'),
            request('/api/podcasts/follows'),
          ]);
          if (!active || token !== revision) return;
          signedIn = true;
          if (p.status === 'fulfilled')
            progress = new Map(p.value.entries.map((e) => [e.episodeId, e]));
          if (f.status === 'fulfilled') follows = new Set(f.value.showIds);
        }
      } catch {}
      if (!active || token !== revision) return;
      status.textContent = '';
      if (target?.kind === 'shows') {
        const show = catalog.shows.find((s) => s.slug === target.id);
        if (show) {
          showSeries(show);
          return;
        }
      }
      if (target?.kind === 'episodes') {
        const episode = catalog.episodes.find(
          (e) => e.id === target.id || e.slug === target.id,
        );
        if (episode) {
          root.replaceChildren();
          root.append(
            button('Back to podcasts', () => render()),
            node('p', episode.description),
          );
          episodes('Episode', [episode]);
          return;
        }
      }
      render();
      if (target) status.textContent = t('Podcast unavailable.');
    } catch (e) {
      if (active && token === revision)
        status.textContent = e.message || t('Unable to load podcasts');
    }
  }
  return { open, leave };
}
