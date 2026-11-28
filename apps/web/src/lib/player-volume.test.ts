import { beforeEach, describe, expect, it } from 'vitest';
import { usePlayer } from './player-store';

beforeEach(() => {
  usePlayer.setState({ volume: 0.8, muted: false });
});

describe('volume and mute behavior', () => {
  it('restores an audible volume when unmuting from zero', () => {
    usePlayer.getState().setVolume(0);
    expect(usePlayer.getState().muted).toBe(true);
    usePlayer.getState().toggleMute();
    expect(usePlayer.getState().muted).toBe(false);
    expect(usePlayer.getState().volume).toBe(0.8);
  });

  it('remembers the listener-selected volume while toggling mute', () => {
    usePlayer.getState().setVolume(0.37);
    usePlayer.getState().toggleMute();
    expect(usePlayer.getState().muted).toBe(true);
    expect(usePlayer.getState().volume).toBe(0.37);
    usePlayer.getState().toggleMute();
    expect(usePlayer.getState().muted).toBe(false);
    expect(usePlayer.getState().volume).toBe(0.37);
  });

  it('clamps volume changes and does not mark a silent slider as unmuted', () => {
    usePlayer.getState().setVolume(-2);
    expect(usePlayer.getState().volume).toBe(0);
    expect(usePlayer.getState().muted).toBe(true);

    usePlayer.getState().setVolume(2);
    expect(usePlayer.getState().volume).toBe(1);
    expect(usePlayer.getState().muted).toBe(false);

    usePlayer.getState().setVolume(Number.NaN);
    expect(usePlayer.getState().volume).toBe(0);
    expect(usePlayer.getState().muted).toBe(true);
  });
});
