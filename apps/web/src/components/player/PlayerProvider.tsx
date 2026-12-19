'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { qualifiedPlayThresholdMs, type PlaybackEventInput } from '@ai-music/contracts';
import { apiRequest } from '@/lib/client-api';
import { usePlayer } from '@/lib/player-store';
import {
  canPrepareNextTrack,
  crossfadeGains,
  isActiveAudioTransition,
  releaseAudioSource,
} from '@/lib/audio-transitions';
import { readDiscoveryExclusions } from '@/lib/discovery-preferences';
import {
  recoverablePlaybackPosition,
  streamRecoveryDelayMs,
} from '@/lib/player-stream-recovery';
import {
  PLAYER_SESSION_KEY,
  buildPlayerSession,
  parsePlayerSession,
} from '@/lib/player-session';
import type { CatalogTrack, HomeData } from '@/lib/data/queries';
import { isPodcastPlayback } from '@/lib/podcast-playback';
import {
  readPodcastProgress,
  readPodcastSyncRecords,
  replacePodcastSyncRecords,
  savePodcastProgress,
  clearPodcastProgress,
  PODCAST_PROGRESS_EVENT,
  type SavedPodcastProgress,
} from '@/lib/podcast-progress-store';
import { useToast } from '@/components/providers/ToastProvider';

interface PlaybackAuthorization {
  sessionId: string;
  streamUrl: string;
  durationMs: number;
  trackId: string;
}

export function PlayerProvider({
  children,
  viewerId,
}: {
  children: React.ReactNode;
  viewerId: string | null;
}) {
  const storageKey = `${PLAYER_SESSION_KEY}:${viewerId ?? 'guest'}`;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastUiTimeUpdateRef = useRef(0);
  const playbackStartRef = useRef<number | null>(null);
  const lastStreamStallRef = useRef<number | null>(null);
  const playbackEpochRef = useRef(0);
  const standbyRef = useRef<HTMLAudioElement | null>(null);
  const warmedRef = useRef<{ trackId: string; result: PlaybackAuthorization } | null>(
    null,
  );
  const warmingRef = useRef<string | null>(null);
  const crossfadingRef = useRef(false);
  const crossfadeTargetRef = useRef<string | null>(null);
  const incomingTimeRef = useRef(0);
  const handoffTargetRef = useRef<string | null>(null);

  const sessionRef = useRef<string | null>(null);
  const podcastCountRef = useRef({ episodeId: '', sessionId: '', submitted: false });
  const audibleRef = useRef({
    accumulated: 0,
    lastTime: 0,
    qualified: false,
    lastSent: 0,
  });
  const [stream, setStream] = useState<string | null>(null);
  const streamRef = useRef<string | null>(null);
  const recoveryAttemptsRef = useRef(0);
  const previousAuthorizedTrackRef = useRef<string | null>(null);
  const recoveryPendingRef = useRef(false);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryGenerationRef = useRef(0);
  const { toast } = useToast();
  // Keep failures scoped to one uninterrupted skip run. A successfully playing
  // track clears the list, so a later listener selection may play it again.
  const failedTrackIdsRef = useRef<Set<string>>(new Set());
  const skipFailedPlayback = useCallback(
    (failedTrackId: string) => {
      const state = usePlayer.getState();
      if (state.track?.id !== failedTrackId || isPodcastPlayback(state.track)) return;
      failedTrackIdsRef.current.add(failedTrackId);
      const advanced = state.skipFailed(failedTrackIdsRef.current);
      if (advanced) {
        toast('Unable to play this song. Skipping to the next track.', 'error');
      } else {
        usePlayer
          .getState()
          .setError('Unable to play the queued songs. Please try another track.');
      }
    },
    [toast],
  );
  const track = usePlayer((state) => state.track);
  const trackId = track?.id;
  const playbackRequestId = usePlayer((state) => state.playbackRequestId);
  const pendingRestoreTime = useRef<number | null>(null);
  const pendingRestoreTrackId = useRef<string | null>(null);
  const startSentRef = useRef(false);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const crossfadeSeconds = usePlayer((state) => state.crossfadeSeconds);
  const playbackRate = usePlayer((state) => state.playbackRate);
  const sleepUntil = usePlayer((state) => state.sleepUntil);
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const seekRequest = usePlayer((state) => state.seekRequest);

  // Transition preferences are local to the listener, never synced to a room
  // or included in signed playback URLs.
  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem('oddio-crossfade-seconds'));
      usePlayer.getState().setCrossfadeSeconds(stored);
    } catch {
      /* Private browser mode continues with crossfade disabled. */
    }
    const unsubscribe = usePlayer.subscribe((state, prior) => {
      if (state.crossfadeSeconds === prior.crossfadeSeconds) return;
      try {
        window.localStorage.setItem(
          'oddio-crossfade-seconds',
          String(state.crossfadeSeconds),
        );
      } catch {
        /* Optional preference persistence. */
      }
    });
    return unsubscribe;
  }, []);

  // Playback speed is a listener preference, not part of a signed stream URL.
  // Restore it without changing the speed of regular music.
  useEffect(() => {
    const key = `oddio-podcast-speed:${viewerId ?? 'guest'}`;
    try {
      const saved = Number(window.localStorage.getItem(key));
      usePlayer.getState().setPlaybackRate(saved || 1);
    } catch {
      usePlayer.getState().setPlaybackRate(1);
    }
    const unsubscribe = usePlayer.subscribe((state, previous) => {
      if (state.playbackRate === previous.playbackRate) return;
      try {
        window.localStorage.setItem(key, String(state.playbackRate));
      } catch {
        // Playback still works when storage is blocked.
      }
    });
    return unsubscribe;
  }, [viewerId]);

  // Remember each podcast episode independently, including the one we leave
  // when switching to a different episode. No server writes or autoplay.
  useEffect(() => {
    let lastSavedAt = 0;
    const unsubscribe = usePlayer.subscribe((state, previous) => {
      const changed = state.track?.id !== previous.track?.id;
      if (changed && isPodcastPlayback(previous.track)) {
        savePodcastProgress(
          viewerId,
          previous.track,
          previous.currentTime,
          previous.duration,
        );
      }
      if (!isPodcastPlayback(state.track)) return;
      const now = Date.now();
      if (changed || now - lastSavedAt >= 2500) {
        lastSavedAt = now;
        savePodcastProgress(viewerId, state.track, state.currentTime, state.duration);
      }
    });
    const saveOnExit = () => {
      const state = usePlayer.getState();
      savePodcastProgress(viewerId, state.track, state.currentTime, state.duration);
    };
    window.addEventListener('pagehide', saveOnExit);
    return () => {
      saveOnExit();
      unsubscribe();
      window.removeEventListener('pagehide', saveOnExit);
    };
  }, [viewerId]);

  // Sync multiple podcast positions across a signed-in listener's devices.
  // Local saves work offline; reconnect/visibility triggers a best-effort merge.
  useEffect(() => {
    if (!viewerId) return;
    let stopped = false;
    let syncing = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastPulled = 0;
    const send = async () => {
      if (stopped || syncing || !navigator.onLine) return;
      syncing = true;
      try {
        if (!lastPulled || Date.now() - lastPulled > 60_000) {
          const cloud = await apiRequest<{ entries: SavedPodcastProgress[] }>(
            '/api/podcasts/progress',
          );
          if (stopped) return;
          replacePodcastSyncRecords(viewerId, cloud.entries);
          lastPulled = Date.now();
        }
        const entries = readPodcastSyncRecords(viewerId);
        if (!entries.length) return;
        const cloud = await apiRequest<{
          entries: SavedPodcastProgress[];
          saved: boolean;
        }>('/api/podcasts/progress', {
          method: 'PUT',
          body: JSON.stringify({ entries }),
        });
        if (!stopped) replacePodcastSyncRecords(viewerId, cloud.entries);
      } catch {
        // An offline listener keeps their local history and retries on reconnect.
        lastPulled = 0;
      } finally {
        syncing = false;
      }
    };
    const schedule = () => {
      if (stopped || timer) return;
      timer = setTimeout(() => {
        timer = null;
        void send();
      }, 12_000);
    };
    const onFocus = () => {
      lastPulled = 0;
      schedule();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onFocus();
    };
    void send();
    window.addEventListener(PODCAST_PROGRESS_EVENT, schedule);
    window.addEventListener('online', onFocus);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener(PODCAST_PROGRESS_EVENT, schedule);
      window.removeEventListener('online', onFocus);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [viewerId]);

  // A new selection must silence the outgoing media element synchronously.
  // Waiting for the trackId/stream React effects leaves the previous source
  // audible during the new track's playback authorization request.
  useEffect(() => {
    const unsubscribe = usePlayer.subscribe((state, previous) => {
      if (state.track?.id === previous.track?.id) return;
      // Ignore asynchronous play() rejections from the previous selection.
      playbackEpochRef.current += 1;
      const outgoing = audioRef.current;
      if (outgoing) releaseAudioSource(outgoing);

      // During an intentional crossfade the standby element already contains
      // the incoming track. Let it finish its handoff to the primary player.
      const incomingCrossfade =
        crossfadingRef.current && crossfadeTargetRef.current === state.track?.id;
      if (!incomingCrossfade) {
        const standby = standbyRef.current;
        if (standby) {
          standby.pause();
          standby.removeAttribute('src');
          standby.load();
        }
        crossfadingRef.current = false;
        crossfadeTargetRef.current = null;
        incomingTimeRef.current = 0;
        handoffTargetRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  // Discard speculative audio when the listener pauses or changes the first
  // queued track. Otherwise an unused standby MP3 can occupy iOS media memory
  // indefinitely, even if the queue is cleared.
  useEffect(() => {
    const unsubscribe = usePlayer.subscribe((state, previous) => {
      const nextChanged = state.queue[0]?.id !== previous.queue[0]?.id;
      const paused = !state.isPlaying && previous.isPlaying;
      if ((!nextChanged && !paused) || crossfadingRef.current) return;
      warmedRef.current = null;
      warmingRef.current = null;
      const standby = standbyRef.current;
      if (!standby?.getAttribute('src')) return;
      standby.pause();
      standby.removeAttribute('src');
      standby.preload = 'none';
      standby.load();
    });
    return unsubscribe;
  }, []);

  // A track change invalidates all in-flight stream refresh attempts.
  useEffect(() => {
    recoveryGenerationRef.current += 1;
    recoveryAttemptsRef.current = 0;
    recoveryPendingRef.current = false;
    if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current);
    recoveryTimerRef.current = null;
    streamRef.current = null;
    return () => {
      recoveryGenerationRef.current += 1;
      if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current);
    };
  }, [trackId]);

  // Keep the current queue and preferences in this tab. Restoring never
  // automatically starts audio: playback always needs a user gesture.
  useEffect(() => {
    // Signed-in listeners retain their queue across browser restarts. Guests
    // retain the original per-tab behavior to avoid persistent shared data.
    // Some privacy modes throw even when accessing the Storage getter.
    // Keep playback functional without persistence when storage is disabled.
    const storage = {
      getItem: (key: string) => {
        try {
          return (viewerId ? window.localStorage : window.sessionStorage).getItem(key);
        } catch {
          return null;
        }
      },
      setItem: (key: string, value: string) => {
        try {
          (viewerId ? window.localStorage : window.sessionStorage).setItem(key, value);
        } catch {
          // In-memory playback keeps working.
        }
      },
      removeItem: (key: string) => {
        try {
          (viewerId ? window.localStorage : window.sessionStorage).removeItem(key);
        } catch {
          // Storage may be disabled.
        }
      },
    };
    let disposed = false;
    let localExists = false;
    try {
      const session = parsePlayerSession(storage.getItem(storageKey));
      localExists = Boolean(session);
      if (session) {
        pendingRestoreTime.current = session.currentTime;
        pendingRestoreTrackId.current = session.track?.id ?? null;
        usePlayer.setState({
          track: session.track,
          station: null,
          queue: session.queue,
          queueUndo: null,
          history: [],
          currentTime: session.currentTime,
          duration: session.track?.durationMs ? session.track.durationMs / 1000 : 0,
          volume: session.volume,
          muted: session.muted,
          repeat: session.repeat,
          shuffle: session.shuffle,
          autoplay: session.autoplay,
          isPlaying: false,
          expanded: false,
          error: null,
          buffering: false,
          seekRequest: null,
        });
      } else {
        usePlayer.setState({
          track: null,
          station: null,
          queue: [],
          history: [],
          isPlaying: false,
          currentTime: 0,
          duration: 0,
          error: null,
          buffering: false,
          seekRequest: null,
        });
      }
    } catch {
      // Browser storage might be disabled; the player works without it.
    }

    // Only fetch cloud state for a blank local session. Do not replace a
    // track manually selected while the request was in flight. Never autoplay.
    if (viewerId && !localExists) {
      void apiRequest<{ session: unknown }>('/api/player/resume')
        .then(({ session }) => {
          if (disposed || usePlayer.getState().track) return;
          const restored = parsePlayerSession(JSON.stringify(session));
          if (!restored) return;
          pendingRestoreTime.current = restored.currentTime;
          pendingRestoreTrackId.current = restored.track?.id ?? null;
          usePlayer.setState({
            track: restored.track,
            station: null,
            queue: restored.queue,
            currentTime: restored.currentTime,
            duration: (restored.track?.durationMs ?? 0) / 1000,
            volume: restored.volume,
            muted: restored.muted,
            repeat: restored.repeat,
            shuffle: restored.shuffle,
            autoplay: restored.autoplay,
            isPlaying: false,
            expanded: false,
            seekRequest: null,
          });
        })
        .catch(() => undefined);
    }

    const save = () => {
      const state = usePlayer.getState();
      try {
        if (!state.track) {
          storage.removeItem(storageKey);
          return;
        }
        storage.setItem(
          storageKey,
          JSON.stringify(
            buildPlayerSession({
              version: 1,
              track: state.track,
              queue: state.queue,
              currentTime: state.currentTime,
              volume: state.volume,
              muted: state.muted,
              repeat: state.repeat,
              shuffle: state.shuffle,
              autoplay: state.autoplay,
            }),
          ),
        );
      } catch {
        // Browsers can reject storage writes in private or restricted contexts.
      }
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cloudTimer: ReturnType<typeof setTimeout> | null = null;
    const saveCloud = () => {
      if (!viewerId) return;
      const state = usePlayer.getState();
      if (!state.track || isPodcastPlayback(state.track)) return;
      void apiRequest('/api/player/resume', {
        method: 'PUT',
        body: JSON.stringify({
          trackId: state.track.id,
          queueTrackIds: state.queue.map((item) => item.id).slice(0, 50),
          currentTime: Math.max(0, Math.min(state.currentTime, 14400)),
          volume: state.volume,
          muted: state.muted,
          repeat: state.repeat,
          shuffle: state.shuffle,
          autoplay: state.autoplay,
        }),
      }).catch(() => undefined);
    };
    let lastTimelineSaveAt = 0;
    const unsubscribe = usePlayer.subscribe((state, previous) => {
      // Position ticks should not stringify and write the whole queue every
      // half second. Preserve immediate persistence for track/control changes.
      const clockOnly =
        state.currentTime !== previous.currentTime &&
        state.track === previous.track &&
        state.queue === previous.queue &&
        state.isPlaying === previous.isPlaying &&
        state.volume === previous.volume &&
        state.muted === previous.muted &&
        state.repeat === previous.repeat &&
        state.shuffle === previous.shuffle &&
        state.autoplay === previous.autoplay;
      if (clockOnly && Date.now() - lastTimelineSaveAt < 5000) return;
      if (clockOnly) lastTimelineSaveAt = Date.now();
      if (timer) clearTimeout(timer);
      timer = setTimeout(save, 400);
      if (viewerId && !cloudTimer) {
        // Time updates fire continuously during playback. Throttle rather
        // than debounce, or a song that keeps playing would never sync.
        cloudTimer = setTimeout(() => {
          cloudTimer = null;
          saveCloud();
        }, 10_000);
      }
    });
    window.addEventListener('pagehide', save);
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      if (cloudTimer) clearTimeout(cloudTimer);
      save();
      unsubscribe();
      window.removeEventListener('pagehide', save);
    };
  }, [storageKey, viewerId]);

  const sendEvent = useCallback(
    (eventType: PlaybackEventInput['eventType'], audibleMs: number) => {
      const state = usePlayer.getState();
      if (!state.track || isPodcastPlayback(state.track) || !sessionRef.current) return;
      const payload: PlaybackEventInput = {
        sessionId: sessionRef.current,
        trackId: state.track.id,
        eventType,
        audibleMs: Math.round(audibleMs),
        requestId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
      // Retries use the SAME request ID so a delayed response cannot double
      // count. Only show the success toast after the server confirms storage.
      const deliver = async (attempt: number): Promise<void> => {
        try {
          const result = await apiRequest<{
            qualified: boolean;
            alreadyQualified?: boolean;
          }>('/api/playback/events', { method: 'POST', body: JSON.stringify(payload) });
          if (
            eventType === 'qualified' &&
            (result.qualified || result.alreadyQualified) &&
            usePlayer.getState().track?.id === payload.trackId
          ) {
            toast('Qualified play recorded.', 'success');
          }
        } catch (error) {
          if (eventType !== 'qualified') return;
          if (attempt < 2) {
            window.setTimeout(() => void deliver(attempt + 1), 1500 * (attempt + 1));
            return;
          }
          console.warn('Qualified playback event could not be recorded', error);
          if (usePlayer.getState().track?.id === payload.trackId) {
            toast('Could not count this play. Please check your connection.', 'error');
          }
        }
      };
      void deliver(0);
    },
    [toast],
  );

  useEffect(() => {
    if (!trackId) return;
    if (crossfadingRef.current && crossfadeTargetRef.current !== trackId) {
      standbyRef.current?.pause();
      crossfadingRef.current = false;
      crossfadeTargetRef.current = null;
      incomingTimeRef.current = 0;
    }
    let cancelled = false;
    const state = usePlayer.getState();
    // Manual Retry is for the same track: retain the listening position and
    // accumulated progress rather than replaying from the beginning.
    const retryingSameTrack = previousAuthorizedTrackRef.current === trackId;
    if (retryingSameTrack) {
      pendingRestoreTime.current = recoverablePlaybackPosition(
        audioRef.current?.currentTime ?? Number.NaN,
        state.currentTime,
        state.duration,
      );
      pendingRestoreTrackId.current = trackId;
    } else {
      // A newly restored session already has its playback position staged.
      // Keep it until loadedmetadata seeks the media element; clear it only
      // for an unrelated user-selected track.
      if (pendingRestoreTrackId.current !== trackId) {
        pendingRestoreTime.current = null;
        pendingRestoreTrackId.current = null;
        if (isPodcastPlayback(state.track)) {
          const position = readPodcastProgress(viewerId).find(
            (item) => item.episodeId === trackId,
          )?.seconds;
          if (position && state.currentTime < 15) {
            pendingRestoreTime.current = position;
            pendingRestoreTrackId.current = trackId;
            usePlayer.getState().setCurrentTime(position);
          }
        }
      }
      audibleRef.current = { accumulated: 0, lastTime: 0, qualified: false, lastSent: 0 };
      podcastCountRef.current = { episodeId: '', sessionId: '', submitted: false };
      startSentRef.current = false;
    }
    previousAuthorizedTrackRef.current = trackId;
    state.setError(null);
    state.setBuffering(true);
    playbackStartRef.current = performance.now();
    lastStreamStallRef.current = null;
    sessionRef.current = null;
    streamRef.current = null;
    setStream(null);

    const warmed =
      warmedRef.current?.trackId === trackId ? warmedRef.current.result : null;
    if (warmed) {
      warmedRef.current = null;
      handoffTargetRef.current = trackId;
      sessionRef.current = warmed.sessionId;
      streamRef.current = warmed.streamUrl;
      setStream(warmed.streamUrl);
      usePlayer.getState().setDuration(warmed.durationMs / 1000);
      // The secondary element may already be playing the new track. Keep it
      // audible until the primary element has started the authorized source.
      if (crossfadingRef.current && crossfadeTargetRef.current === trackId) {
        const overlapSeconds = Math.max(0, incomingTimeRef.current);
        pendingRestoreTrackId.current = trackId;
        pendingRestoreTime.current = overlapSeconds;
        // Preserve actual audible overlap for qualified play counting.
        // No duplicate events are submitted for an inaudible prefetched song.
        audibleRef.current.accumulated = overlapSeconds * 1000;
        audibleRef.current.lastTime = overlapSeconds;
        audibleRef.current.lastSent = 0;
        audibleRef.current.qualified = false;
      }
    } else if (isPodcastPlayback(state.track)) {
      sessionRef.current = null;
      const url = `/api/podcasts/episodes/${encodeURIComponent(trackId)}/audio`;
      streamRef.current = url;
      setStream(url);
      state.setDuration((state.track?.durationMs ?? 0) / 1000);
    } else
      apiRequest<PlaybackAuthorization>(`/api/tracks/${trackId}/playback`, {
        method: 'POST',
      })
        .then((result) => {
          if (cancelled) return;
          sessionRef.current = result.sessionId;
          streamRef.current = result.streamUrl;
          setStream(result.streamUrl);
          usePlayer.getState().setDuration(result.durationMs / 1000);
        })
        .catch(() => {
          if (cancelled) return;
          // Signed stream authorization may fail before the audio element
          // receives a source. Treat this as a failed song, not a stopped queue.
          skipFailedPlayback(trackId);
        });

    return () => {
      cancelled = true;
    };
  }, [trackId, playbackRequestId, sendEvent, skipFailedPlayback]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!stream) {
      // Also abort a same-track Retry; unlike a track switch, it does not
      // trigger the synchronous track-ID subscription above.
      if (audio.getAttribute('src')) releaseAudioSource(audio);
      return;
    }
    audio.src = stream;
    audio.load();
    if (usePlayer.getState().isPlaying) {
      const epoch = playbackEpochRef.current;
      void audio.play().catch((error: unknown) => {
        if (playbackEpochRef.current !== epoch) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Gesture restrictions are not broken songs; leave Play available.
        // All other play() failures should advance the queue for music.
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          usePlayer.getState().setPlaying(false);
          return;
        }
        const failed = usePlayer.getState().track;
        if (failed && !isPodcastPlayback(failed)) {
          skipFailedPlayback(failed.id);
          return;
        }
        usePlayer.getState().setPlaying(false);
      });
    }
  }, [stream, skipFailedPlayback]);

  // Apply speed directly to media elements; Spotify-like music remains at 1x.
  useEffect(() => {
    const rate = isPodcastPlayback(usePlayer.getState().track) ? playbackRate : 1;
    if (audioRef.current) audioRef.current.playbackRate = rate;
    if (standbyRef.current) standbyRef.current.playbackRate = rate;
  }, [playbackRate, trackId, stream]);

  // A sleep timer pauses audio at its deadline, without clearing the queue or position.
  useEffect(() => {
    if (!sleepUntil) return;
    const check = () => {
      if (Date.now() >= sleepUntil) {
        usePlayer.getState().setPlaying(false);
        usePlayer.getState().setSleepTimer(0);
      }
    };
    check();
    const delay = Math.max(0, sleepUntil - Date.now());
    const timer = window.setTimeout(check, Math.min(delay, 2_147_483_647));
    // Background Safari timers may be suspended; re-check the real deadline
    // when the page becomes active instead of polling every second.
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [sleepUntil]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !stream) return;
    if (isPlaying) {
      const epoch = playbackEpochRef.current;
      void audio.play().catch((error: unknown) => {
        if (playbackEpochRef.current !== epoch) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Gesture restrictions are not broken songs; leave Play available.
        // All other play() failures should advance the queue for music.
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          usePlayer.getState().setPlaying(false);
          return;
        }
        const failed = usePlayer.getState().track;
        if (failed && !isPodcastPlayback(failed)) {
          skipFailedPlayback(failed.id);
          return;
        }
        usePlayer.getState().setPlaying(false);
      });
      if (crossfadingRef.current) void standbyRef.current?.play().catch(() => undefined);
    } else {
      audio.pause();
      standbyRef.current?.pause();
    }
  }, [isPlaying, stream, skipFailedPlayback]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const state = usePlayer.getState();
    const gains = crossfadingRef.current
      ? crossfadeGains(
          Math.max(0, audio.duration - audio.currentTime),
          state.crossfadeSeconds,
        )
      : { outgoing: 1, incoming: 0 };
    // iOS does not honor HTMLMediaElement.volume, but does support the
    // dedicated muted flag. Keep it in sync for both media elements.
    audio.muted = muted || volume === 0;
    audio.volume = (muted ? 0 : volume) * gains.outgoing;
    if (standbyRef.current) {
      standbyRef.current.muted = muted || volume === 0;
      standbyRef.current.volume = (muted ? 0 : volume) * gains.incoming;
    }
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !seekRequest) return;
    const duration = Number.isFinite(audio.duration)
      ? audio.duration
      : seekRequest.seconds;
    audio.currentTime = Math.min(Math.max(seekRequest.seconds, 0), duration || 0);
    audibleRef.current.lastTime = audio.currentTime;
    usePlayer.getState().setCurrentTime(audio.currentTime);
    // A deliberate seek invalidates a transition that was already underway.
    if (crossfadingRef.current) {
      standbyRef.current?.pause();
      crossfadingRef.current = false;
      crossfadeTargetRef.current = null;
      audio.volume = usePlayer.getState().muted ? 0 : usePlayer.getState().volume;
    }
  }, [seekRequest]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    const clearStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = null;
    };

    const onTimeUpdate = () => {
      const state = usePlayer.getState();
      const time = audio.currentTime;
      const standby = standbyRef.current;
      const remaining = audio.duration - time;
      const queued = state.queue[0];
      const connection = (
        navigator as Navigator & {
          connection?: { saveData?: boolean; effectiveType?: string };
        }
      ).connection;
      // Do not fetch an entire second audio file on cellular 3G / data saver.
      // A more conservative warmup is preferable to starving the playing song.
      const constrainedNetwork =
        !navigator.onLine ||
        connection?.saveData ||
        connection?.effectiveType === 'slow-2g' ||
        connection?.effectiveType === '2g' ||
        connection?.effectiveType === '3g';
      if (
        standby &&
        !constrainedNetwork &&
        canPrepareNextTrack({
          remainingSeconds: remaining,
          playing: state.isPlaying,
          repeatOne: state.repeat === 'one',
          queued: Boolean(queued),
        }) &&
        queued &&
        !isPodcastPlayback(state.track) &&
        !isPodcastPlayback(queued)
      ) {
        const warmId = queued.id;
        const sourceId = state.track?.id ?? null;
        if (warmedRef.current?.trackId !== warmId && warmingRef.current !== warmId) {
          warmingRef.current = warmId;
          void apiRequest<PlaybackAuthorization>(`/api/tracks/${warmId}/playback`, {
            method: 'POST',
          })
            .then((result) => {
              const latest = usePlayer.getState();
              if (
                warmingRef.current !== warmId ||
                !isActiveAudioTransition({
                  sourceTrackId: sourceId,
                  nextTrackId: warmId,
                  activeTrackId: latest.track?.id ?? null,
                  activeNextTrackId: latest.queue[0]?.id ?? null,
                  playing: latest.isPlaying,
                })
              )
                return;
              warmedRef.current = { trackId: warmId, result };
              standby.src = result.streamUrl;
              standby.preload = 'auto';
              standby.load();
            })
            .catch(() => undefined)
            .finally(() => {
              if (warmingRef.current === warmId) warmingRef.current = null;
            });
        }
      }
      if (
        standby &&
        state.crossfadeSeconds > 0 &&
        queued &&
        warmedRef.current?.trackId === queued.id &&
        Number.isFinite(remaining) &&
        remaining <= state.crossfadeSeconds &&
        remaining > 0 &&
        state.isPlaying &&
        state.repeat !== 'one' &&
        !isPodcastPlayback(state.track) &&
        !isPodcastPlayback(queued)
      ) {
        if (
          !crossfadingRef.current &&
          standby.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          const sourceId = state.track?.id ?? null;
          const nextId = queued.id;
          standby.currentTime = 0;
          standby.volume = 0;
          void standby
            .play()
            .then(() => {
              const latest = usePlayer.getState();
              if (
                !isActiveAudioTransition({
                  sourceTrackId: sourceId,
                  nextTrackId: nextId,
                  activeTrackId: latest.track?.id ?? null,
                  activeNextTrackId: latest.queue[0]?.id ?? null,
                  playing: latest.isPlaying,
                })
              ) {
                // The play promise settled after a manual change or pause.
                // Never resurrect the now-unwanted standby audio element.
                standby.pause();
                return;
              }
              crossfadingRef.current = true;
              crossfadeTargetRef.current = nextId;
            })
            .catch(() => undefined);
        }
        if (crossfadingRef.current && crossfadeTargetRef.current === queued.id) {
          incomingTimeRef.current = standby.currentTime;
          const gains = crossfadeGains(remaining, state.crossfadeSeconds);
          audio.volume = (state.muted ? 0 : state.volume) * gains.outgoing;
          standby.volume = (state.muted ? 0 : state.volume) * gains.incoming;
        }
      }
      const audible = audibleRef.current;
      const delta = time - audible.lastTime;
      if (!audio.paused && delta > 0 && delta < 1.5) {
        audible.accumulated += delta * 1000;
      }
      audible.lastTime = time;
      // Native timeupdate fires several times per second. Keep audio and
      // play qualification accurate, but avoid re-rendering every player
      // widget and the large lyrics/queue overlay on every media event.
      const now = performance.now();
      // Keep native audio, listening qualification, and gapless transitions
      // running when the tab is hidden. React progress updates are purely
      // visual and should not wake up the entire app every 500ms on iOS.
      const uiInterval = document.hidden ? 15_000 : 500;
      if (
        now - lastUiTimeUpdateRef.current >= uiInterval ||
        audio.paused ||
        time >= audio.duration - 0.6
      ) {
        lastUiTimeUpdateRef.current = now;
        state.setCurrentTime(time);
      }
      const threshold = qualifiedPlayThresholdMs(state.track?.durationMs ?? 0);
      if (
        state.track &&
        isPodcastPlayback(state.track) &&
        audible.accumulated >= threshold
      ) {
        const podcastCount = podcastCountRef.current;
        if (podcastCount.episodeId !== state.track.id) {
          podcastCountRef.current = {
            episodeId: state.track.id,
            sessionId: crypto.randomUUID(),
            submitted: false,
          };
        }
        const currentCount = podcastCountRef.current;
        if (!currentCount.submitted && !audio.paused) {
          currentCount.submitted = true;
          const payload = {
            episodeId: currentCount.episodeId,
            sessionId: currentCount.sessionId,
            audibleMs: Math.round(audible.accumulated),
          };
          void apiRequest('/api/podcasts/listens', {
            method: 'POST',
            body: JSON.stringify(payload),
          }).catch((error) => {
            console.warn('Unable to record podcast listen', error);
            // Retry with the same idempotent session ID on the next timeupdate.
            if (podcastCountRef.current.sessionId === payload.sessionId) {
              podcastCountRef.current.submitted = false;
            }
          });
        }
      }
      if (
        !isPodcastPlayback(state.track) &&
        !audible.qualified &&
        threshold > 0 &&
        audible.accumulated >= threshold
      ) {
        audible.qualified = true;
        sendEvent('qualified', audible.accumulated);
        // Wait for server confirmation in sendEvent before showing success.
      }
      if (audible.accumulated - audible.lastSent >= 15000) {
        audible.lastSent = audible.accumulated;
        sendEvent('progress', audible.accumulated);
      }
    };

    const onLoaded = () => {
      // A restored seek must wait for the new stream's metadata.
      if (
        pendingRestoreTime.current !== null &&
        pendingRestoreTrackId.current === usePlayer.getState().track?.id
      ) {
        const position = pendingRestoreTime.current;
        pendingRestoreTime.current = null;
        pendingRestoreTrackId.current = null;
        const maximum = Number.isFinite(audio.duration) ? audio.duration : position;
        audio.currentTime = Math.min(Math.max(position, 0), maximum || 0);
        usePlayer.getState().setCurrentTime(audio.currentTime);
        audibleRef.current.lastTime = audio.currentTime;
      }
      pendingRestoreTime.current = null;
      pendingRestoreTrackId.current = null;
      if (!usePlayer.getState().isPlaying) usePlayer.getState().setBuffering(false);
      if (Number.isFinite(audio.duration)) {
        usePlayer.getState().setDuration(audio.duration);
      }
    };
    const onWaiting = () => {
      if (audio.paused || audio.ended) return;
      if (lastStreamStallRef.current === null)
        lastStreamStallRef.current = performance.now();
      usePlayer.getState().setBuffering(true);
      // Safari can remain in waiting forever without emitting media error.
      // A bounded recovery reauthorizes and resumes at the last audible time.
      if (!stallTimer) {
        const trackAtStall = usePlayer.getState().track?.id;
        stallTimer = setTimeout(() => {
          stallTimer = null;
          if (
            !audio.paused &&
            audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA &&
            usePlayer.getState().track?.id === trackAtStall
          ) {
            onError();
          }
        }, 12000);
      }
    };
    const onPlaying = () => {
      clearStallTimer();
      if (handoffTargetRef.current === usePlayer.getState().track?.id) {
        handoffTargetRef.current = null;
        const standby = standbyRef.current;
        if (standby) {
          standby.pause();
          standby.removeAttribute('src');
          standby.load();
        }
        crossfadingRef.current = false;
        crossfadeTargetRef.current = null;
        incomingTimeRef.current = 0;
        audio.volume = usePlayer.getState().muted ? 0 : usePlayer.getState().volume;
      }
      if (
        crossfadingRef.current &&
        crossfadeTargetRef.current === usePlayer.getState().track?.id
      ) {
        const standby = standbyRef.current;
        if (standby) {
          standby.pause();
          standby.removeAttribute('src');
          standby.load();
        }
        crossfadingRef.current = false;
        crossfadeTargetRef.current = null;
        incomingTimeRef.current = 0;
        audio.volume = usePlayer.getState().muted ? 0 : usePlayer.getState().volume;
      }
      usePlayer.getState().setBuffering(false);
      // The next successfully playing song ends the bounded failure chain.
      failedTrackIdsRef.current.clear();
      if (playbackStartRef.current !== null) {
        const delay = performance.now() - playbackStartRef.current;
        if (delay >= 0 && delay < 120000) {
          try {
            performance.clearMeasures('oddio:audio-startup');
            performance.measure('oddio:audio-startup', {
              start: playbackStartRef.current,
              duration: delay,
            });
          } catch {
            /* Optional diagnostic on older WebKit. */
          }
        }
        playbackStartRef.current = null;
      }
      if (lastStreamStallRef.current !== null) {
        const stalledFor = performance.now() - lastStreamStallRef.current;
        if (stalledFor >= 0 && stalledFor < 120000) {
          try {
            performance.clearMeasures('oddio:audio-rebuffer');
            performance.measure('oddio:audio-rebuffer', {
              start: lastStreamStallRef.current,
              duration: stalledFor,
            });
          } catch {
            /* Optional diagnostic on older WebKit. */
          }
        }
        lastStreamStallRef.current = null;
      }
      if (!startSentRef.current && sessionRef.current) {
        startSentRef.current = true;
        sendEvent('start', 0);
      }
    };
    const onError = () => {
      clearStallTimer();
      const state = usePlayer.getState();
      const currentTrackId = state.track?.id;
      if (isPodcastPlayback(state.track)) {
        // Podcast playback uses a published-episode endpoint, not the track
        // authorization/recovery API. Never retry it as a music track.
        state.setBuffering(false);
        state.setError('Unable to play this podcast episode. Please try again.');
        return;
      }
      // Ignore errors caused by clearing the old source during a track change.
      if (!currentTrackId || !streamRef.current || recoveryPendingRef.current) return;
      const attempt = ++recoveryAttemptsRef.current;
      const delay = streamRecoveryDelayMs(attempt);
      if (delay === null) {
        state.setBuffering(false);
        skipFailedPlayback(currentTrackId);
        return;
      }

      const resumeAt = recoverablePlaybackPosition(
        audio.currentTime,
        state.currentTime,
        state.duration,
      );
      pendingRestoreTime.current = resumeAt;
      pendingRestoreTrackId.current = currentTrackId;
      recoveryPendingRef.current = true;
      state.setBuffering(true);
      const generation = recoveryGenerationRef.current;
      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null;
        if (
          recoveryGenerationRef.current !== generation ||
          usePlayer.getState().track?.id !== currentTrackId
        )
          return;
        void apiRequest<PlaybackAuthorization>(`/api/tracks/${currentTrackId}/playback`, {
          method: 'POST',
        })
          .then((result) => {
            if (
              recoveryGenerationRef.current !== generation ||
              usePlayer.getState().track?.id !== currentTrackId
            )
              return;
            sessionRef.current = result.sessionId;
            streamRef.current = result.streamUrl;
            recoveryPendingRef.current = false;
            setStream(result.streamUrl);
          })
          .catch(() => {
            if (
              recoveryGenerationRef.current !== generation ||
              usePlayer.getState().track?.id !== currentTrackId
            )
              return;
            recoveryPendingRef.current = false;
            skipFailedPlayback(currentTrackId);
          });
      }, delay);
    };
    const onEnded = () => {
      clearStallTimer();
      const state = usePlayer.getState();
      if (isPodcastPlayback(state.track)) clearPodcastProgress(viewerId, state.track!.id);
      // Standby handoff is complete only after the next primary stream starts.
      // If the preauthorized stream expired, normal per-track playback recovery
      // still runs and the secondary source is discarded.

      sendEvent('complete', audibleRef.current.accumulated);
      if (state.repeat === 'one') {
        audio.currentTime = 0;
        state.seek(0);
        void audio.play().catch(() => state.setPlaying(false));
        return;
      }
      const advanced = state.advance();
      if (!advanced && state.station && state.autoplay) {
        const currentId = state.track?.id;
        const station = state.station;
        const exclusions = readDiscoveryExclusions(viewerId);
        const alreadyPlayed = [
          ...state.history.map((item) => item.id),
          ...(currentId ? [currentId] : []),
          ...exclusions.trackIds,
        ].slice(-100);
        const params = new URLSearchParams({ kind: station.kind });
        if (station.seedId) params.set('seed', station.seedId);
        if (alreadyPlayed.length) params.set('exclude', alreadyPlayed.join(','));
        if (exclusions.genreIds.length)
          params.set('blockedGenres', exclusions.genreIds.join(','));
        void apiRequest<{ tracks: CatalogTrack[] }>(
          '/api/discovery/mix?' + params.toString(),
        )
          .then(async ({ tracks }) => {
            if (tracks.length > 0) return { tracks, restart: false };
            // The whole eligible catalog has been played. Start a fresh cycle,
            // but never replay the just-finished track immediately.
            const current = usePlayer.getState();
            if (
              current.track?.id !== currentId ||
              current.station?.kind !== station.kind ||
              current.station?.seedId !== station.seedId ||
              current.isPlaying ||
              !current.autoplay
            )
              return { tracks: [], restart: false };
            const restarted = new URLSearchParams(params);
            const avoid = [...exclusions.trackIds, ...(currentId ? [currentId] : [])];
            if (avoid.length)
              restarted.set('exclude', [...new Set(avoid)].slice(-100).join(','));
            else restarted.delete('exclude');
            const next = await apiRequest<{ tracks: CatalogTrack[] }>(
              '/api/discovery/mix?' + restarted.toString(),
            );
            return { tracks: next.tracks, restart: true };
          })
          .then(({ tracks, restart }) => {
            const latest = usePlayer.getState();
            if (
              latest.track?.id !== currentId ||
              latest.station?.kind !== station.kind ||
              latest.station?.seedId !== station.seedId ||
              latest.isPlaying ||
              !latest.autoplay
            )
              return;
            if (tracks.length > 0) {
              if (restart) latest.startFlow(tracks, station);
              else latest.continueStation(tracks);
            }
          })
          .catch(() => undefined);
        return;
      }
      if (!advanced && state.autoplay && !isPodcastPlayback(state.track)) {
        void apiRequest<HomeData>('/api/home')
          .then((home) => {
            const currentId = usePlayer.getState().track?.id;
            const pool: CatalogTrack[] = [...home.trending, ...home.latest].filter(
              (item) => item.id !== currentId,
            );
            const first = pool[0];
            if (first) {
              usePlayer.getState().play(first, pool.slice(1));
            }
          })
          .catch(() => undefined);
      }
    };

    const onReturnToForeground = () => {
      if (!document.hidden) {
        lastUiTimeUpdateRef.current = performance.now();
        usePlayer.getState().setCurrentTime(audio.currentTime);
      }
    };
    document.addEventListener('visibilitychange', onReturnToForeground);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('error', onError);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('ended', onEnded);
      document.removeEventListener('visibilitychange', onReturnToForeground);
      clearStallTimer();
    };
  }, [sendEvent, toast, viewerId, skipFailedPlayback]);

  useEffect(() => {
    if (!track || typeof navigator === 'undefined' || !('mediaSession' in navigator))
      return;
    const mediaSession = navigator.mediaSession;
    try {
      mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist?.name ?? 'Oddio',
        album: 'Oddio',
      });
      mediaSession.setActionHandler('play', () => usePlayer.getState().setPlaying(true));
      mediaSession.setActionHandler('pause', () =>
        usePlayer.getState().setPlaying(false),
      );
      mediaSession.setActionHandler('previoustrack', () =>
        usePlayer.getState().previous(),
      );
      mediaSession.setActionHandler('nexttrack', () => usePlayer.getState().next());
      mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number')
          usePlayer.getState().seek(details.seekTime);
      });
      mediaSession.setActionHandler('seekbackward', (details) => {
        const state = usePlayer.getState();
        state.seek(Math.max(0, state.currentTime - (details.seekOffset ?? 10)));
      });
      mediaSession.setActionHandler('seekforward', (details) => {
        const state = usePlayer.getState();
        state.seek(
          Math.min(state.duration, state.currentTime + (details.seekOffset ?? 10)),
        );
      });
    } catch {
      // Media Session is best-effort.
    }
  }, [track]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = !track
      ? 'none'
      : isPlaying
        ? 'playing'
        : 'paused';
  }, [isPlaying, track]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const mediaSession = navigator.mediaSession;
    if (!('setPositionState' in mediaSession)) return;
    const updatePosition = () => {
      const state = usePlayer.getState();
      if (!state.track || !Number.isFinite(state.duration) || state.duration <= 0) return;
      try {
        mediaSession.setPositionState({
          duration: state.duration,
          playbackRate: isPodcastPlayback(state.track) ? state.playbackRate : 1,
          position: Math.max(0, Math.min(state.currentTime, state.duration)),
        });
      } catch {
        // Lock-screen controls are optional browser capabilities.
      }
    };
    updatePosition();
    if (!isPlaying) return;
    const interval = window.setInterval(updatePosition, 1000);
    return () => window.clearInterval(interval);
  }, [track, isPlaying]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!usePlayer.getState().track) return;
      event.preventDefault();
      usePlayer.getState().toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      {children}
      <audio ref={audioRef} preload="none" aria-hidden="true" />
      <audio ref={standbyRef} preload="none" aria-hidden="true" />
    </>
  );
}
