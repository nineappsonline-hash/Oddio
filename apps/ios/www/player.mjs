import { t } from './i18n.mjs';
import { registerPlugin } from '@capacitor/core';
import { parseSrt, activeLine } from './lyrics.mjs';
import { assetUrl, request } from './api.mjs';
import { haptic } from './native.mjs';
import { prepareQueue } from './queue.mjs';
import { shouldShowTrackFailure } from './player-events.mjs';
const audio = registerPlugin('OddioAudio');
let playing = false;
let currentId = '',
  cues = [],
  lyricState = 'idle',
  lyricsVisible = false,
  position = 0;
let shuffle = false,
  repeatMode = 'off';
function showLyrics() {
  $('lyric-panel').hidden = !lyricsVisible;
  $('cover').hidden = lyricsVisible || !$('cover').getAttribute('src');
  $('lyrics-toggle').setAttribute('aria-pressed', String(lyricsVisible));
  if (lyricsVisible)
    $('lyric-panel').textContent =
      lyricState === 'loading'
        ? t('Loading lyrics…')
        : lyricState === 'ready'
          ? activeLine(cues, position) || '♪'
          : t('Synced lyrics unavailable');
}
async function loadLyrics(id) {
  lyricState = 'loading';
  cues = [];
  showLyrics();
  try {
    const result = await request(
      '/api/tracks/' + encodeURIComponent(id) + '/synced-lyrics',
    );
    if (currentId !== id) return;
    cues = parseSrt(result.srt);
    lyricState = cues.length ? 'ready' : 'empty';
  } catch {
    if (currentId !== id) return;
    lyricState = 'empty';
  }
  showLyrics();
}
const $ = (id) => document.getElementById(id);
const error = (message) => {
  $('player-error').textContent = message;
  $('full-error').textContent = message;
};
function time(seconds) {
  const n = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}
export async function playTrack(track, tracks) {
  void haptic();
  error('');
  try {
    const queue = prepareQueue(track, tracks);
    await audio.setQueue({
      startId: queue.startId,
      tracks: queue.tracks.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist?.name || '',
        artwork: assetUrl(t.artwork?.url),
        podcast: !!t.podcast,
        durationMs: t.durationMs || 0,
        resume: t.resume || 0,
      })),
    });
  } catch (e) {
    error(e.message || 'Playback unavailable');
  }
}
async function action(fn) {
  void haptic();
  try {
    await fn();
  } catch (e) {
    error(e.message || 'Playback unavailable');
  }
}
export async function initPlayer() {
  await audio.addListener('state', (s) => {
    playing = s.intent ?? s.playing;
    position = s.position;
    $('output-name').textContent = s.outputName || t('Audio output');
    $('audio-output').classList.toggle('active-route', !!s.airPlay);
    $('lyrics-toggle').hidden = !!s.podcast;
    if (s.podcast) lyricsVisible = false;
    shuffle = s.shuffle;
    repeatMode = s.repeatMode;
    if (currentId !== s.id) {
      currentId = s.id;
      cues = [];
      lyricState = 'idle';
      error('');
      if (s.artwork) {
        $('cover').src = s.artwork;
        $('mini-cover').src = s.artwork;
        $('mini-cover').hidden = false;
      } else {
        $('cover').removeAttribute('src');
        $('mini-cover').removeAttribute('src');
        $('mini-cover').hidden = true;
      }
      if (lyricsVisible) void loadLyrics(s.id);
    }
    $('full-title').textContent = s.title;
    $('full-artist').textContent = s.artist;
    $('full-toggle').textContent = playing ? 'Ⅱ' : '';
    $('full-toggle').setAttribute('aria-label', playing ? t('Pause') : t('Play'));
    $('full-toggle').classList.toggle('oddio-play', !playing);
    $('full-position').max = String(Math.max(1, s.duration));
    if (document.activeElement !== $('full-position'))
      $('full-position').value = String(s.position);
    $('full-elapsed').textContent = time(s.position) + ' / ' + time(s.duration);
    $('full-previous').disabled = !s.canPrevious;
    $('full-next').disabled = !s.canNext;
    $('shuffle').setAttribute('aria-pressed', String(shuffle));
    $('repeat').setAttribute('aria-pressed', String(repeatMode !== 'off'));
    $('repeat').setAttribute('aria-label', t('Repeat ' + repeatMode));
    $('repeat').textContent = repeatMode === 'one' ? '↻¹' : '↻';
    showLyrics();
    $('player').hidden = false;
    $('player-title').textContent = s.title;
    $('player-artist').textContent = s.artist;
    $('toggle').textContent = playing ? t('Pause') : t('Play');
    $('toggle').classList.toggle('oddio-play', !playing);
    $('toggle').setAttribute('aria-label', playing ? t('Pause') : t('Play'));
    $('position').max = String(Math.max(1, s.duration));
    if (document.activeElement !== $('position'))
      $('position').value = String(s.position);
    $('elapsed').textContent = time(s.position) + ' / ' + time(s.duration);
    $('previous').disabled = !s.canPrevious;
    $('next').disabled = !s.canNext;
  });
  await audio.addListener('reset', () => {
    playing = false;
    currentId = '';
    cues = [];
    lyricState = 'idle';
    position = 0;
    $('player').hidden = true;
    $('full-player').hidden = true;
    $('cover').removeAttribute('src');
    error('');
  });
  // A failure emitted for a superseded item must not paint an error on the
  // newly selected song. Native callbacks may cross the JS bridge out of order.
  await audio.addListener('failed', (s) => {
    if (shouldShowTrackFailure(s, currentId)) error(s.message || 'Track unavailable');
  });
  const background = [
    document.querySelector('.app-header'),
    document.querySelector('main'),
    document.querySelector('.bottom-nav'),
    $('player'),
    document.querySelector('footer'),
  ];
  function fullScreen(open) {
    $('full-player').hidden = !open;
    for (const element of background) if (element) element.inert = open;
    if (open) $('close-player').focus();
    else if (!$('player').hidden) $('expand-player').focus();
  }
  $('expand-player').addEventListener('click', () => fullScreen(true));
  $('close-player').addEventListener('click', () => fullScreen(false));
  $('full-player').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') fullScreen(false);
  });
  await audio.addListener('reset', () => fullScreen(false));
  $('lyrics-toggle').addEventListener('click', () => {
    lyricsVisible = !lyricsVisible;
    if (lyricsVisible && lyricState === 'idle') void loadLyrics(currentId);
    showLyrics();
  });
  $('audio-output').addEventListener('click', () =>
    action(() =>
      audio.showAudioOutput({ arabic: document.documentElement.lang === 'ar' }),
    ),
  );
  $('shuffle').addEventListener('click', () =>
    action(() => audio.setModes({ shuffle: !shuffle })),
  );
  $('repeat').addEventListener('click', () =>
    action(() =>
      audio.setModes({ repeatMode: { off: 'all', all: 'one', one: 'off' }[repeatMode] }),
    ),
  );
  $('full-toggle').addEventListener('click', () =>
    action(() => (playing ? audio.pause() : audio.resume())),
  );
  $('full-position').addEventListener('change', () =>
    action(() => audio.seek({ seconds: Number($('full-position').value) })),
  );
  $('full-previous').addEventListener('click', () =>
    action(() => audio.skip({ offset: -1 })),
  );
  $('full-next').addEventListener('click', () => action(() => audio.skip({ offset: 1 })));
  $('toggle').addEventListener('click', () =>
    action(() => (playing ? audio.pause() : audio.resume())),
  );
  $('position').addEventListener('change', () =>
    action(() => audio.seek({ seconds: Number($('position').value) })),
  );
  $('previous').addEventListener('click', () => action(() => audio.skip({ offset: -1 })));
  $('next').addEventListener('click', () => action(() => audio.skip({ offset: 1 })));
}
