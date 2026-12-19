import { initNotifications } from './notifications.mjs';
import { t, language, setLanguage, applyLanguage, countLabel } from './i18n.mjs';
import { App } from '@capacitor/app';
import { parseLink } from './links.mjs';
import {
  home,
  search,
  assetUrl,
  request,
  initBackend,
  isLocalSimulatorDebug,
} from './api.mjs';
import { playTrack, initPlayer } from './player.mjs';
import { initAccount } from './account.mjs';
import { createLibrary, trackActions } from './library.mjs';
import { createPodcasts } from './podcasts.mjs';
import { createDiscovery } from './discovery.mjs';
import { shareContent } from './native.mjs';
import { contentMenu } from './menu.mjs';
const root = document.querySelector('#content');
const status = document.querySelector('#status');
const form = document.querySelector('#search');
let revision = 0;
applyLanguage();
const langButton = document.getElementById('language-switch');
langButton.textContent = language() === 'ar' ? 'English' : 'العربية';
langButton.addEventListener('click', () => {
  setLanguage(language() === 'ar' ? 'en' : 'ar');
  location.reload();
});
function selectNav(id) {
  const homeView = id === 'nav-home';
  form.hidden = !homeView;
  document.querySelector('main > h1').hidden = !homeView;
  document.body.dataset.screen = id;
  for (const b of document.querySelectorAll('.bottom-nav button')) {
    if (b.id === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}
for (const b of document.querySelectorAll('.bottom-nav button'))
  b.addEventListener('click', () => {
    selectNav(b.id);
    window.scrollTo(0, 0);
  });
document
  .getElementById('nav-home')
  .addEventListener('click', () => document.getElementById('home').click());
function node(tag, text, className) {
  const el = document.createElement(tag);
  if (['strong', 'small', 'h2', 'p'].includes(tag)) el.dir = 'auto';
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function section(title, tracks) {
  if (!Array.isArray(tracks) || !tracks.length) return;
  const group = node('section');
  group.append(node('h2', t(title)));
  const grid = node('div', '', 'grid');
  for (const track of tracks) {
    const card = node('article', '', 'card');
    const art = node('div', '', 'art');
    try {
      const url = assetUrl(track.artwork?.url);
      if (url) {
        const img = node('img');
        img.src = url;
        img.alt = '';
        img.loading = 'lazy';
        art.append(img);
      }
    } catch {}
    card.append(
      art,
      node('strong', track.title || t('Untitled')),
      node('small', track.artist?.name || ''),
    );
    if (Number.isFinite(track.qualifiedPlays))
      card.append(node('small', countLabel(track.qualifiedPlays, 'plays')));
    const play = node('button', t('Play'), 'card-play');
    play.type = 'button';
    play.addEventListener('click', () => playTrack(track, tracks));
    card.append(play);
    const actions = trackActions(
      track,
      node,
      () => {},
      (message) => {
        status.textContent = message;
      },
    );
    const [like, add] = actions.children;
    const row = node('div', '', 'card-controls');
    const menu = contentMenu(node, track.title || 'Track', [
      {
        label: () =>
          (track.liked ?? track.isLiked) ? 'Remove from favorites' : 'Add to favorites',
        run: () => like.click(),
      },
      { label: 'Add to playlist', run: () => add.click() },
      track.visibility === 'public'
        ? { label: 'Share', run: () => shareContent('track', track.id) }
        : null,
      track.artist?.slug
        ? {
            label: 'Go to artist',
            run: () => {
              revision++;
              library.leave();
              podcasts.leave();
              selectNav('discover-button');
              return discovery.artist(track.artist.slug);
            },
          }
        : null,
    ]);
    row.append(play, menu);
    card.append(row);
    grid.append(card);
  }
  group.append(grid);
  root.append(group);
}
const library = createLibrary({ root, status, section, node });
const podcasts = createPodcasts({ root, status, node });
const discovery = createDiscovery({ root, status, section, node });
document.getElementById('discover-button').addEventListener('click', () => {
  revision++;
  library.leave();
  podcasts.leave();
  void discovery.open();
});
document.getElementById('podcasts-button').addEventListener('click', () => {
  revision++;
  library.leave();
  discovery.leave();
  void podcasts.open();
});
document.getElementById('library-button').addEventListener('click', () => {
  revision++;
  podcasts.leave();
  discovery.leave();
  void library.open();
});
async function load(query) {
  selectNav('nav-home');
  library.leave();
  podcasts.leave();
  discovery.leave();
  const current = ++revision;
  status.textContent = t('Loading…');
  root.replaceChildren();
  try {
    const data = query ? await search(query) : await home();
    if (current !== revision) return;
    if (query) section('Search results', data.tracks);
    else {
      section('Featured', data.hero ? [data.hero] : []);
      section('Trending', data.trending);
      section('Fresh AI releases', data.latest);
    }
    status.textContent = root.children.length ? '' : t('No tracks found.');
  } catch (e) {
    if (current === revision)
      status.textContent = t('Unable to load music. Please try again.');
  }
}
form.addEventListener('submit', (e) => {
  e.preventDefault();
  load(form.elements.q.value.trim());
});
document.querySelector('#home').addEventListener('click', () => {
  form.reset();
  document.getElementById('playlist-picker').close();
  load('');
});
async function openLink(raw) {
  // Simulator-only end-to-end AVPlayer check. Never enabled for production.
  if (raw === 'oddio://qa/audio' && isLocalSimulatorDebug()) {
    const data = await home();
    const tracks = [data.hero, ...(data.trending || []), ...(data.latest || [])].filter(
      Boolean,
    );
    if (!tracks.length) throw new Error('No demo tracks for simulator audio test');
    await playTrack(tracks[0], tracks);
    return true;
  }
  const target = parseLink(raw);
  if (!target) return false;
  revision++;
  library.leave();
  podcasts.leave();
  discovery.leave();
  if (target.kind === 'artists') {
    selectNav('discover-button');
    await discovery.artist(target.id);
  } else if (target.kind === 'albums') {
    selectNav('discover-button');
    await discovery.album(target.id);
  } else if (target.kind === 'playlists') {
    selectNav('library-button');
    await library.openPlaylist(target.id);
  } else if (target.kind === 'shows' || target.kind === 'episodes') {
    selectNav('podcasts-button');
    await podcasts.open(target);
  } else if (target.kind === 'tracks') {
    selectNav('nav-home');
    const token = revision;
    root.replaceChildren();
    status.textContent = t('Loading track…');
    try {
      const track = await request('/api/tracks/' + encodeURIComponent(target.id));
      if (token !== revision) return true;
      status.textContent = '';
      section('Track', [track]);
    } catch (e) {
      if (token === revision) status.textContent = e.message;
    }
  }
  return true;
}
const notifications = initNotifications(openLink);
async function start() {
  await initBackend();
  await Promise.all([
    initPlayer(),
    initAccount(() => {
      notifications.reset();
      form.reset();
      load('');
    }),
  ]);
  void notifications.refresh();
  await App.addListener('appUrlOpen', (event) => {
    void openLink(event.url);
  });
  const launch = await App.getLaunchUrl();
  if (!launch?.url || !(await openLink(launch.url))) await load('');
}
start().catch(() => {
  status.textContent = t('Native player unavailable');
});
