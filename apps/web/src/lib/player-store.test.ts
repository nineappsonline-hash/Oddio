import { beforeEach, describe, expect, it } from 'vitest';
import type { CatalogTrack } from '@/lib/data/queries';
import { usePlayer } from './player-store';

// Only the fields used by queue actions are required for these unit tests.
const track = (id: string) =>
  ({ id, title: id, durationMs: 60_000, artwork: { accent: '#000' } }) as CatalogTrack;
const a = track('a');
const b = track('b');
const c = track('c');

const ids = () => usePlayer.getState().queue.map((item) => item.id);

describe('reversible queue edits', () => {
  beforeEach(() => {
    usePlayer.setState({
      track: a,
      queue: [b, c],
      history: [],
      queueUndo: null,
      isPlaying: false,
      currentTime: 0,
      duration: 60,
      shuffle: false,
      repeat: 'off',
      station: null,
    });
  });

  it('undoes removal, but not an invalid removal', () => {
    usePlayer.getState().removeFromQueue('b');
    expect(ids()).toEqual(['c']);
    usePlayer.getState().undoQueue();
    expect(ids()).toEqual(['b', 'c']);
    expect(usePlayer.getState().queueUndo).toBeNull();

    usePlayer.getState().removeFromQueue('missing');
    expect(usePlayer.getState().queueUndo).toBeNull();
  });

  it('undoes clear even when the queue becomes empty', () => {
    usePlayer.getState().clearQueue();
    expect(ids()).toEqual([]);
    usePlayer.getState().undoQueue();
    expect(ids()).toEqual(['b', 'c']);
    usePlayer.getState().clearQueue();
    usePlayer.getState().clearQueue();
    usePlayer.getState().undoQueue();
    expect(ids()).toEqual(['b', 'c']);
  });

  it('undoes both drag-reorder and accessible up/down move', () => {
    usePlayer.getState().reorderQueue(0, 1);
    expect(ids()).toEqual(['c', 'b']);
    usePlayer.getState().undoQueue();
    expect(ids()).toEqual(['b', 'c']);
    usePlayer.getState().moveInQueue('c', 'up');
    expect(ids()).toEqual(['c', 'b']);
    usePlayer.getState().undoQueue();
    expect(ids()).toEqual(['b', 'c']);
  });

  it('does not restore obsolete queue snapshots after advancing playback', () => {
    usePlayer.getState().clearQueue();
    usePlayer.getState().addToQueue(b);
    expect(usePlayer.getState().queueUndo).toBeNull();

    usePlayer.getState().clearQueue();
    usePlayer.getState().addToQueue(b);
    usePlayer.getState().next();
    usePlayer.getState().undoQueue();
    expect(usePlayer.getState().track?.id).toBe('b');
    expect(ids()).toEqual([]);
  });

  it('does not overwrite subsequent queue additions when Undo is clicked', () => {
    usePlayer.getState().removeFromQueue('b');
    usePlayer.getState().addToQueue(b);
    usePlayer.getState().undoQueue();
    expect(ids()).toEqual(['c', 'b']);
  });
});

describe('player volume state', () => {
  beforeEach(() => {
    usePlayer.setState({ volume: 0.8, muted: false });
  });

  it('preserves the previous volume while mute is toggled', () => {
    usePlayer.getState().setVolume(0.65);
    usePlayer.getState().toggleMute();
    expect(usePlayer.getState().muted).toBe(true);
    expect(usePlayer.getState().volume).toBe(0.65);
    usePlayer.getState().toggleMute();
    expect(usePlayer.getState().muted).toBe(false);
    expect(usePlayer.getState().volume).toBe(0.65);
  });

  it('clamps dragged volume and mutes at zero', () => {
    usePlayer.getState().setVolume(1.5);
    expect(usePlayer.getState().volume).toBe(1);
    usePlayer.getState().setVolume(-0.1);
    expect(usePlayer.getState().volume).toBe(0);
    expect(usePlayer.getState().muted).toBe(true);
  });

  it('normalizes non-finite input without leaving an invalid slider value', () => {
    usePlayer.getState().setVolume(Number.NaN);
    expect(usePlayer.getState().volume).toBe(0);
    expect(usePlayer.getState().muted).toBe(true);
    usePlayer.getState().setVolume(Number.POSITIVE_INFINITY);
    expect(usePlayer.getState().volume).toBe(0);
    expect(usePlayer.getState().muted).toBe(true);
  });
});

describe('automatic skip for unplayable songs', () => {
  beforeEach(() => {
    usePlayer.setState({
      track: a,
      queue: [b, c],
      history: [],
      queueUndo: null,
      isPlaying: true,
      repeat: 'all',
      buffering: true,
      error: null,
    });
  });

  it('continues playing the next song even with repeat-all enabled', () => {
    expect(usePlayer.getState().skipFailed(new Set(['a']))).toBe(true);
    expect(usePlayer.getState().track?.id).toBe('b');
    expect(ids()).toEqual(['c']);
    expect(usePlayer.getState().isPlaying).toBe(true);
    expect(usePlayer.getState().history.map((item) => item.id)).toEqual(['a']);
  });

  it('bypasses consecutive broken songs without replaying them', () => {
    expect(usePlayer.getState().skipFailed(new Set(['a', 'b']))).toBe(true);
    expect(usePlayer.getState().track?.id).toBe('c');
    expect(ids()).toEqual([]);
    expect(usePlayer.getState().isPlaying).toBe(true);
  });

  it('stops safely if the remaining queue is entirely broken', () => {
    expect(usePlayer.getState().skipFailed(new Set(['a', 'b', 'c']))).toBe(false);
    expect(usePlayer.getState().track?.id).toBe('a');
    expect(usePlayer.getState().isPlaying).toBe(false);
    expect(usePlayer.getState().buffering).toBe(false);
    expect(ids()).toEqual([]);
  });

  it('does not restart failed songs just because repeat-one is on', () => {
    usePlayer.setState({ repeat: 'one' });
    expect(usePlayer.getState().skipFailed(new Set(['a']))).toBe(true);
    expect(usePlayer.getState().track?.id).toBe('b');
  });
});
