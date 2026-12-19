import { t, language, countLabel } from './i18n.mjs';
import { request, assetUrl } from './api.mjs';
import { shareButton } from './native.mjs';
import { playTrack } from './player.mjs';
export function createDiscovery({ root, status, section, node }) {
  let active = false,
    rev = 0;
  const api = (kind, params = {}) =>
    request('/api/discovery/browse?' + new URLSearchParams({ kind, ...params }));
  const button = (label, fn) => {
    const b = node('button', t(label));
    b.type = 'button';
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        if (active) status.textContent = e.message;
      } finally {
        b.disabled = false;
      }
    });
    return b;
  };
  function leave() {
    active = false;
    rev++;
  }
  async function view(kind = 'directory', params = {}) {
    active = true;
    const token = ++rev;
    root.replaceChildren();
    status.textContent = t('Loading…');
    try {
      const data = await api(kind, params);
      if (!active || token !== rev) return;
      status.textContent = '';
      if (kind !== 'directory') root.append(button('Back to discover', () => view()));
      const collection = (label, items, getLabel, click) => {
        root.append(node('h2', t(label)));
        const grid = node('div', '', 'discover-grid');
        for (const item of items || [])
          grid.append(button(getLabel(item), () => click(item)));
        if (!grid.children.length) grid.append(node('p', t('Nothing here yet.')));
        root.append(grid);
      };
      if (kind === 'directory') {
        root.append(node('h2', t('Discover music')));
        const shortcuts = node('div', '', 'discover-grid');
        shortcuts.append(
          button('Top tracks · all time', () => view('charts')),
          button('Soundspace', () => view('soundspace')),
        );
        root.append(shortcuts);
        const mix = button('For you', async () => {
          const n = ++rev;
          root.replaceChildren();
          root.append(button('Back to discover', () => view()));
          status.textContent = t('Loading mix…');
          const result = await request('/api/discovery/mix?kind=daily');
          if (!active || n !== rev) return;
          status.textContent = '';
          section('Daily mix', result.tracks);
          if (!result.tracks?.length)
            root.append(node('p', t('No recommendations yet.')));
        });
        shortcuts.append(mix);
        collection(
          'Genres',
          data.genres,
          (g) => (language() === 'ar' ? g.labelAr || g.labelEn : g.labelEn),
          (g) => view('genre', { id: g.slug }),
        );
        collection(
          'Moods',
          data.moods,
          (m) => (language() === 'ar' ? m.labelAr || m.labelEn : m.labelEn),
          (m) => view('mood', { id: m.slug }),
        );
        collection(
          'Artists',
          data.artists,
          (a) => a.name,
          (a) => view('artist', { id: a.slug }),
        );
        collection(
          'Albums',
          data.albums,
          (a) => a.title,
          (a) => view('album', { id: a.id }),
        );
      } else if (kind === 'artist') {
        root.append(
          node('h2', data.artist.name),
          node('p', data.artist.bio),
          node('p', countLabel(data.followerCount ?? 0, 'followers')),
          shareButton(node, 'artist', data.artist.slug, (message) => {
            status.textContent = message;
          }),
        );
        const follow = button(data.isFollowing ? 'Unfollow' : 'Follow', async () => {
          const result = await request(
            '/api/artists/' + encodeURIComponent(data.artist.id) + '/follow',
            'POST',
          );
          follow.textContent = result.following ? t('Unfollow') : t('Follow');
        });
        root.append(follow);
        section('Tracks', data.tracks);
        collection(
          'Albums',
          data.albums,
          (a) => a.title,
          (a) => view('album', { id: a.id }),
        );
      } else if (kind === 'album') {
        root.append(
          node('h2', data.album.title),
          button(data.artist.name, () => view('artist', { id: data.artist.slug })),
          node('p', data.album.description),
          shareButton(node, 'album', data.album.id, (message) => {
            status.textContent = message;
          }),
        );
        try {
          const src = assetUrl(data.album.artworkUrl);
          if (src) {
            const img = node('img');
            img.src = src;
            img.alt = '';
            img.className = 'collection-cover';
            root.append(img);
          }
        } catch {}
        section('Tracks', data.tracks);
      } else if (kind === 'soundspace') {
        root.append(
          node('h2', t('Soundspace')),
          node(
            'p',
            t('Choose your mood and how adventurous your next listen should be.'),
          ),
        );
        const form = node('form', '', 'soundspace-form');
        const select = (label, values, current) => {
          const s = node('select');
          s.setAttribute('aria-label', t(label));
          for (const v of values) {
            const o = node('option', t(v));
            o.value = v;
            s.append(o);
          }
          s.value = current;
          return s;
        };
        const mood = select(
          'Mood',
          ['all', 'calm', 'energy', 'night', 'nostalgia'],
          params.mood || 'all',
        );
        const level = select(
          'Discovery',
          ['familiar', 'balanced', 'surprise'],
          params.discovery || 'balanced',
        );
        const submit = node('button', t('Update mix'));
        form.append(mood, level, submit);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          view('soundspace', { mood: mood.value, discovery: level.value });
        });
        root.append(form);
        const tracks = data.picks.map((p) => p.track);
        if (tracks.length)
          root.append(button('Play mix', () => playTrack(tracks[0], tracks)));
        section('Your mix', tracks);
        if (!tracks.length) root.append(node('p', t('No tracks match this mood.')));
      } else {
        const title =
          kind === 'charts'
            ? 'Top tracks · all time'
            : (data.genre || data.mood)?.labelEn || 'Tracks';
        section(title, data.tracks);
        if (!data.tracks?.length) root.append(node('p', t('No tracks yet.')));
      }
    } catch (e) {
      if (active && token === rev)
        status.textContent = e.message || t('Unable to load discovery');
    }
  }
  return {
    open: () => view(),
    artist: (slug) => view('artist', { id: slug }),
    album: (id) => view('album', { id }),
    leave,
  };
}
