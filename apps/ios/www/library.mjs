import { t, language, countLabel } from './i18n.mjs';
import { shareButton } from './native.mjs';
import { request } from './api.mjs';
const path = (id) => '/api/playlists/' + encodeURIComponent(id);
export function createLibrary({ root, status, section, node }) {
  let revision = 0,
    active = false;
  const button = (label, fn) => {
    const el = node('button', t(label));
    el.type = 'button';
    el.addEventListener('click', async () => {
      el.disabled = true;
      try {
        await fn();
      } catch (e) {
        status.textContent = e.message || t('Request failed');
      } finally {
        el.disabled = false;
      }
    });
    return el;
  };
  function leave() {
    active = false;
    revision++;
  }
  async function open() {
    active = true;
    const token = ++revision;
    root.replaceChildren();
    status.textContent = t('Loading library…');
    try {
      const user = await request('/api/auth/session');
      if (!active || token !== revision) return;
      if (!user) {
        status.textContent = t('Sign in to access your library.');
        root.append(
          button('Sign in', () => document.getElementById('account-button').click()),
        );
        return;
      }
      const data = await request('/api/library');
      if (!active || token !== revision) return;
      status.textContent = '';
      root.append(node('h2', t('Your library')));
      const create = node('form', '', 'playlist-create');
      const title = node('input');
      title.placeholder = t('Playlist name');
      title.maxLength = 120;
      title.required = true;
      title.setAttribute('aria-label', t('Playlist name'));
      const visibility = node('select');
      visibility.setAttribute('aria-label', t('Playlist visibility'));
      for (const value of ['private', 'public']) {
        const opt = node('option', t(value));
        opt.value = value;
        visibility.append(opt);
      }
      const submit = node('button', t('Create'));
      submit.type = 'submit';
      create.append(title, visibility, submit);
      create.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (submit.disabled || !title.value.trim()) return;
        submit.disabled = true;
        try {
          await request('/api/playlists', 'POST', {
            title: title.value.trim(),
            visibility: visibility.value,
            description: '',
          });
          if (active && token === revision) await open();
        } catch (e) {
          if (active && token === revision) status.textContent = e.message;
        } finally {
          submit.disabled = false;
        }
      });
      root.append(create);
      section('Liked songs', data.likedTracks);
      for (const [label, items] of [
        ['Your playlists', data.playlists],
        ['Followed playlists', data.followedPlaylists],
      ]) {
        root.append(node('h2', t(label)));
        if (!items?.length) root.append(node('p', t('No playlists yet.')));
        const list = node('div', '', 'collection-list');
        for (const item of items || []) {
          const entry = button(item.title, () => openPlaylist(item.id));
          entry.textContent = item.title;
          entry.dir = 'auto';
          list.append(entry);
        }
        if (list.children.length) root.append(list);
      }
      section('Recently played', data.history);
      root.append(node('h2', t('Followed artists')));
      for (const artist of data.follows || [])
        root.append(node('p', artist.name, 'library-artist'));
      if (!data.follows?.length) root.append(node('p', t('No followed artists yet.')));
    } catch (e) {
      if (active && token === revision)
        status.textContent = e.message || t('Unable to load library');
    }
  }
  async function openPlaylist(id) {
    active = true;
    const token = ++revision;
    root.replaceChildren();
    status.textContent = t('Loading playlist…');
    try {
      const data = await request(path(id));
      if (!active || token !== revision) return;
      status.textContent = '';
      root.append(button('Back to library', open), node('h2', data.playlist.title));
      if (data.playlist.visibility === 'public')
        root.append(
          shareButton(node, 'playlist', id, (message) => {
            status.textContent = message;
          }),
        );
      section('Tracks', data.tracks);
      if (!data.tracks.length) root.append(node('p', t('This playlist is empty.')));
      if (data.canEdit) {
        const list = node('div', '', 'collection-list');
        for (const track of data.tracks)
          list.append(
            button(t('Remove: ') + track.title, async () => {
              await request(
                path(id) + '/tracks/' + encodeURIComponent(track.id),
                'DELETE',
              );
              if (active && token === revision) await openPlaylist(id);
            }),
          );
        root.append(list);
      }
    } catch (e) {
      if (active && token === revision)
        status.textContent = e.message || t('Unable to load playlist');
    }
  }
  return { open, openPlaylist, leave, isActive: () => active };
}
export function trackActions(track, node, onChange, onError) {
  const box = node('div', '', 'track-actions');
  const like = node('button', (track.liked ?? track.isLiked) ? '♥' : '♡');
  like.type = 'button';
  like.setAttribute('aria-label', t('Toggle favorite'));
  like.addEventListener('click', async () => {
    like.disabled = true;
    try {
      const result = await request(
        '/api/tracks/' + encodeURIComponent(track.id) + '/like',
        'POST',
      );
      track.liked = result.liked;
      like.textContent = result.liked ? '♥' : '♡';
      onChange();
    } catch (e) {
      onError(e.message);
    } finally {
      like.disabled = false;
    }
  });
  const add = node('button', t('+ Playlist'));
  add.type = 'button';
  add.addEventListener('click', async () => {
    add.disabled = true;
    try {
      const data = await request('/api/playlists');
      const picker = document.getElementById('playlist-picker');
      const options = document.getElementById('playlist-options');
      options.replaceChildren();
      for (const list of data.playlists || []) {
        const choice = node('button', list.title);
        choice.type = 'button';
        choice.addEventListener('click', async () => {
          choice.disabled = true;
          try {
            await request(path(list.id) + '/tracks', 'POST', { trackId: track.id });
            picker.close();
            onChange();
          } catch (e) {
            onError(e.message);
          } finally {
            choice.disabled = false;
          }
        });
        options.append(choice);
      }
      if (!options.children.length)
        options.append(node('p', t('Create a playlist in your library first.')));
      if (!picker.open) picker.showModal();
    } catch (e) {
      onError(e.message);
    } finally {
      add.disabled = false;
    }
  });
  box.append(like, add);
  return box;
}
