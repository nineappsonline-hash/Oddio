'use client';

import { create } from 'zustand';
import type { CatalogTrack } from '@/lib/data/queries';
import { moveItem } from '@/lib/reorder-items';

export type RepeatMode = 'off' | 'one' | 'all';
export type StationMode =
  'flow' | 'daily' | 'weekly' | 'song' | 'artist' | 'genre' | 'mood';

interface PlayerState {
  track: CatalogTrack | null;
  queue: CatalogTrack[];
  history: CatalogTrack[];
  queueUndo: CatalogTrack[] | null;
  undoQueue: () => void;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  autoplay: boolean;
  crossfadeSeconds: number;
  playbackRate: number;
  setPlaybackRate: (rate: number) => void;
  sleepUntil: number | null;
  setSleepTimer: (minutes: number) => void;
  setCrossfadeSeconds: (seconds: number) => void;
  station: { kind: StationMode; seedId?: string } | null;
  expanded: boolean;
  error: string | null;
  buffering: boolean;
  seekRequest: { seconds: number; nonce: number } | null;
  playbackRequestId: number;
  retryPlayback: () => void;
  play: (track: CatalogTrack, upcoming?: CatalogTrack[]) => void;
  startFlow: (
    tracks: CatalogTrack[],
    station?: { kind: StationMode; seedId?: string },
  ) => void;
  continueStation: (tracks: CatalogTrack[]) => void;
  toggle: () => void;
  setPlaying: (playing: boolean) => void;
  next: (automatic?: boolean) => boolean;
  skipFailed: (failedTrackIds: ReadonlySet<string>) => boolean;
  previous: () => boolean;
  advance: () => boolean;
  seek: (seconds: number) => void;
  setCurrentTime: (seconds: number) => void;
  setDuration: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  toggleAutoplay: () => void;
  addToQueue: (track: CatalogTrack) => void;
  playNextInQueue: (track: CatalogTrack) => void;
  removeFromQueue: (trackId: string) => void;
  moveInQueue: (trackId: string, direction: 'up' | 'down') => void;
  reorderQueue: (from: number, to: number) => void;
  jumpTo: (trackId: string) => void;
  clearQueue: () => void;
  setExpanded: (expanded: boolean) => void;
  setError: (error: string | null) => void;
  setBuffering: (buffering: boolean) => void;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = temp;
  }
  return copy;
}

export const usePlayer = create<PlayerState>((set, get) => ({
  track: null,
  queue: [],
  history: [],
  queueUndo: null,
  undoQueue: () =>
    set((state) =>
      state.queueUndo === null ? state : { queue: state.queueUndo, queueUndo: null },
    ),
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  repeat: 'off',
  shuffle: false,
  autoplay: true,
  crossfadeSeconds: 0,
  playbackRate: 1,
  setPlaybackRate: (rate) =>
    set({ playbackRate: [0.75, 1, 1.25, 1.5, 2].includes(rate) ? rate : 1 }),
  sleepUntil: null,
  setSleepTimer: (minutes) =>
    set({ sleepUntil: minutes > 0 ? Date.now() + minutes * 60_000 : null }),
  setCrossfadeSeconds: (seconds) =>
    set({ crossfadeSeconds: [0, 3, 5, 8].includes(seconds) ? seconds : 0 }),
  station: null,
  expanded: false,
  error: null,
  buffering: false,
  seekRequest: null,
  playbackRequestId: 0,

  retryPlayback: () =>
    set((state) =>
      state.track
        ? {
            playbackRequestId: state.playbackRequestId + 1,
            error: null,
            buffering: true,
            isPlaying: true,
          }
        : state,
    ),

  play: (track, upcoming = []) => {
    const state = get();
    if (state.track?.id === track.id) {
      set({
        isPlaying: true,
        currentTime: 0,
        seekRequest: { seconds: 0, nonce: (state.seekRequest?.nonce ?? 0) + 1 },
        error: null,
      });
      return;
    }
    const list = state.shuffle ? shuffleArray(upcoming) : upcoming;
    set({
      track,
      station: null,
      queue: list.filter((item) => item.id !== track.id),
      queueUndo: null,
      history: [],
      isPlaying: true,
      currentTime: 0,
      duration: track.durationMs / 1000,
      error: null,
    });
  },
  startFlow: (tracks, station = { kind: 'flow' }) => {
    // Flow is a deliberate ordered mix; don't inherit the user's old shuffle
    // or repeat settings, and rebuild the queue even when its first track
    // happens to be the currently selected song.
    const unique = tracks.filter(
      (item, index, all) => all.findIndex((other) => other.id === item.id) === index,
    );
    const [first, ...rest] = unique;
    if (!first) return;
    set({
      track: first,
      station,
      queue: rest,
      queueUndo: null,
      history: [],
      shuffle: false,
      repeat: 'off',
      autoplay: true,
      isPlaying: true,
      currentTime: 0,
      duration: first.durationMs / 1000,
      seekRequest: { seconds: 0, nonce: (get().seekRequest?.nonce ?? 0) + 1 },
      playbackRequestId: get().playbackRequestId + 1,
      error: null,
      buffering: true,
    });
  },
  continueStation: (tracks) => {
    const state = get();
    if (!state.station || state.isPlaying || state.queue.length > 0) return;
    const previous = new Set([
      ...(state.track ? [state.track.id] : []),
      ...state.history.map((item) => item.id),
    ]);
    const fresh = tracks.filter(
      (item, index, all) =>
        !previous.has(item.id) &&
        all.findIndex((other) => other.id === item.id) === index,
    );
    const [first, ...rest] = fresh;
    if (!first) return;
    set({
      track: first,
      queue: rest,
      queueUndo: null,
      history: state.track ? [...state.history, state.track].slice(-100) : state.history,
      isPlaying: true,
      currentTime: 0,
      duration: first.durationMs / 1000,
      playbackRequestId: state.playbackRequestId + 1,
      error: null,
      buffering: true,
    });
  },
  toggle: () => set((state) => ({ isPlaying: !state.isPlaying })),
  setPlaying: (playing) => set({ isPlaying: playing }),
  setCurrentTime: (seconds) => set({ currentTime: seconds }),
  setDuration: (seconds) => set({ duration: seconds }),
  setVolume: (volume) => {
    // Normalize before deriving mute state: a value outside the native range
    // (for example from wheel/keyboard input) must never leave zero volume
    // marked as unmuted.
    const normalized = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0;
    set({ volume: normalized, muted: normalized === 0 });
  },
  toggleMute: () =>
    set((state) => {
      if (!state.muted && state.volume > 0) return { muted: true };
      // At zero, changing only the mute flag leaves the audio silent.
      // Restore an audible default; otherwise preserve the listener's level.
      return { muted: false, volume: state.volume > 0 ? state.volume : 0.8 };
    }),
  setExpanded: (expanded) => {
    if (get().expanded === expanded) return;
    if (typeof window !== 'undefined') {
      if (expanded) {
        // The full player is an overlay, not a new page. Add one same-URL
        // history entry so the browser Back button minimizes it first.
        if (!window.history.state?.__oddioFullPlayer) {
          window.history.pushState(
            { ...(window.history.state ?? {}), __oddioFullPlayer: true },
            '',
            window.location.href,
          );
        }
      } else if (window.history.state?.__oddioFullPlayer) {
        // Closing via the chevron or Escape consumes the same history entry.
        window.history.back();
      }
    }
    set({ expanded });
  },
  setError: (error) => set({ error, isPlaying: error ? false : get().isPlaying }),
  setBuffering: (buffering) => set({ buffering }),

  next: () => {
    const state = get();
    if (state.queue.length === 0) {
      if (state.repeat === 'all' && state.history.length > 0) {
        const upcoming = [...state.history];
        const [first, ...rest] = upcoming;
        if (first) {
          set({
            track: first,
            queue: rest,
            queueUndo: null,
            history: state.track ? [state.track] : [],
            currentTime: 0,
            duration: first.durationMs / 1000,
            isPlaying: true,
            error: null,
          });
          return true;
        }
      }
      set({ isPlaying: false });
      get().seek(0);
      return false;
    }
    const [first, ...rest] = state.queue;
    if (!first) return false;
    set({
      track: first,
      queue: rest,
      queueUndo: null,
      history: state.track ? [...state.history, state.track] : state.history,
      currentTime: 0,
      duration: first.durationMs / 1000,
      isPlaying: true,
      error: null,
    });
    return true;
  },

  // Failure recovery must never loop through repeat-all or retry a broken track.
  skipFailed: (failedTrackIds) => {
    const state = get();
    const available = state.queue.filter((item) => !failedTrackIds.has(item.id));
    const [first, ...rest] = available;
    if (!first) {
      set({ queue: [], buffering: false, isPlaying: false });
      return false;
    }
    set({
      track: first,
      queue: rest,
      queueUndo: null,
      history: state.track ? [...state.history, state.track].slice(-100) : state.history,
      currentTime: 0,
      duration: first.durationMs / 1000,
      isPlaying: true,
      buffering: true,
      error: null,
    });
    return true;
  },

  previous: () => {
    const state = get();
    if (state.currentTime > 4) {
      get().seek(0);
      return false;
    }
    const history = [...state.history];
    const previous = history.pop();
    if (!previous) {
      get().seek(0);
      return false;
    }
    set({
      track: previous,
      history,
      queue: state.track ? [state.track, ...state.queue] : state.queue,
      queueUndo: null,
      currentTime: 0,
      duration: previous.durationMs / 1000,
      isPlaying: true,
      error: null,
    });
    return true;
  },

  advance: () => {
    const state = get();
    if (state.repeat === 'one') {
      get().seek(0);
      set({ isPlaying: true });
      return true;
    }
    if (state.queue.length > 0) return state.next();
    if (state.repeat === 'all' && state.history.length > 0) return state.next();
    set({ isPlaying: false });
    get().seek(0);
    return false;
  },

  seek: (seconds) =>
    set((state) => ({
      currentTime: seconds,
      seekRequest: { seconds, nonce: (state.seekRequest?.nonce ?? 0) + 1 },
    })),

  cycleRepeat: () =>
    set((state) => ({
      repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off',
    })),

  toggleShuffle: () =>
    set((state) => ({
      shuffle: !state.shuffle,
      queue: !state.shuffle ? shuffleArray(state.queue) : state.queue,
      queueUndo: null,
    })),

  toggleAutoplay: () => set((state) => ({ autoplay: !state.autoplay })),

  addToQueue: (track) =>
    set((state) => {
      if (state.track?.id === track.id) return state;
      if (state.queue.some((item) => item.id === track.id)) return state;
      return { queue: [...state.queue, track], queueUndo: null };
    }),

  playNextInQueue: (track) =>
    set((state) =>
      state.track?.id === track.id
        ? state
        : {
            queue: [track, ...state.queue.filter((item) => item.id !== track.id)],
            queueUndo: null,
          },
    ),

  reorderQueue: (from, to) =>
    set((state) => {
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        to < 0 ||
        from >= state.queue.length ||
        to >= state.queue.length ||
        from === to
      )
        return state;
      return { queue: moveItem(state.queue, from, to), queueUndo: [...state.queue] };
    }),

  removeFromQueue: (trackId) =>
    set((state) =>
      state.queue.some((item) => item.id === trackId)
        ? {
            queue: state.queue.filter((item) => item.id !== trackId),
            queueUndo: [...state.queue],
          }
        : state,
    ),
  moveInQueue: (trackId, direction) =>
    set((state) => {
      const index = state.queue.findIndex((item) => item.id === trackId);
      const target = index + (direction === 'up' ? -1 : 1);
      if (index < 0 || target < 0 || target >= state.queue.length) return state;
      const queue = [...state.queue];
      [queue[index], queue[target]] = [queue[target]!, queue[index]!];
      return { queue, queueUndo: [...state.queue] };
    }),

  jumpTo: (trackId) =>
    set((state) => {
      const index = state.queue.findIndex((item) => item.id === trackId);
      if (index < 0) return state;
      const selected = state.queue[index];
      if (!selected) return state;
      const remaining = state.queue.filter((item) => item.id !== trackId);
      return {
        track: selected,
        queue: remaining,
        queueUndo: null,
        history: state.track ? [...state.history, state.track] : state.history,
        currentTime: 0,
        duration: selected.durationMs / 1000,
        isPlaying: true,
        error: null,
      };
    }),

  clearQueue: () =>
    set((state) =>
      state.queue.length ? { queue: [], queueUndo: [...state.queue] } : state,
    ),
}));
