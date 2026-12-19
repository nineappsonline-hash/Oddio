'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Instagram, Pause, Play, X } from 'lucide-react';
import type { CatalogTrack } from '@/lib/data/queries';
import { isPodcastPlayback } from '@/lib/podcast-playback';
import { canonicalOddioShareUrl } from '@/lib/share-url';
import { shortStorySharePath } from '@/lib/short-share-link';
import { describeStoryVideo, selectStoryVideoType } from '@/lib/story-video-format';
import { hasStoryAudioAdvanced, shouldPaintStoryFrame } from '@/lib/story-clip-timing';
import {
  parseStorySrt,
  storyLyricAt,
  storyLyricFrame,
  type StoryLyricCue,
} from '@/lib/story-lyrics';
import { compactLyricCues } from '@/lib/lyrics-timing';
import { useLocale } from '@/i18n/use-translator';
import { usePlayer } from '@/lib/player-store';

const STORY_WIDTH = 720;
const STORY_HEIGHT = 1280;
const MAX_CLIP_SECONDS = 30;

function formatTime(value: number): string {
  const total = Math.max(0, Math.floor(value));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = '';
  let index = 0;
  for (; index < words.length; index++) {
    const word = words[index]!;
    const candidate = current ? `${current} ${word}` : word;
    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    if (!current) {
      current = word;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines - 1) {
      index++;
      break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && index < words.length) {
    const lineIndex = lines.length - 1;
    const remaining = [lines[lineIndex], ...words.slice(index)].join(' ');
    let short = remaining;
    while (short.length > 1 && context.measureText(`${short}…`).width > maxWidth) {
      short = short.slice(0, -1).trimEnd();
    }
    lines[lineIndex] = `${short}…`;
  }
  return lines;
}

/**
 * Video lyrics must never be ellipsized. Wrap on words first and only split a
 * single very long word when needed to keep every character inside the frame.
 */
function wrapVideoLyric(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/u).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) {
      lines.push(line);
      line = '';
    }
    for (const char of Array.from(word)) {
      if (line && ctx.measureText(line + char).width > maxWidth) {
        lines.push(line);
        line = char;
      } else {
        line += char;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawCenteredLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
) {
  const originalDirection = ctx.direction;
  for (const [index, line] of lines.entries()) {
    ctx.direction = /[\u0600-\u06ff]/.test(line) ? 'rtl' : 'ltr';
    ctx.fillText(line, x, y + index * lineHeight);
  }
  ctx.direction = originalDirection;
}

function drawStory(
  ctx: CanvasRenderingContext2D,
  track: CatalogTrack,
  cover: HTMLImageElement | null,
  logo: HTMLImageElement | null,
  seconds: number,
  length: number,
  ar: boolean,
  lyric?: ReturnType<typeof storyLyricFrame>,
) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);

  // Oddio identity: matte graphite, deep black and #084C61. Never allow
  // theme colors from a track cover to recolor the exported story background.
  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#151d21');
  background.addColorStop(0.48, '#0c1519');
  background.addColorStop(1, '#080d10');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  const ambient = ctx.createRadialGradient(360, 430, 80, 360, 430, 630);
  ambient.addColorStop(0, 'rgba(8,76,97,0.52)');
  ambient.addColorStop(1, 'rgba(8,76,97,0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, width, height);

  // The original multicolor Oddio mark, not a substituted play icon or word.
  if (logo?.complete && logo.naturalWidth > 0) {
    // The official 2172×724 artwork already contains the Oddio wordmark.
    // Draw it once, with its original 3:1 ratio (never force a square).
    const brandWidth = 300;
    const brandHeight = (brandWidth * logo.naturalHeight) / logo.naturalWidth;
    ctx.drawImage(logo, (width - brandWidth) / 2, 75, brandWidth, brandHeight);
  } else {
    // Only a fallback while an asset cannot be loaded.
    ctx.textAlign = 'center';
    ctx.font = '900 58px Arial, sans-serif';
    ctx.fillStyle = '#f5fbfd';
    ctx.fillText('ODDIO', width / 2, 142);
  }

  // Discreet content badge, with consistent spacing across languages.
  ctx.beginPath();
  ctx.roundRect(244, 185, 232, 43, 21);
  ctx.fillStyle = '#173640';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = '700 19px Arial, sans-serif';
  ctx.fillStyle = '#b3d4de';
  ctx.fillText(isPodcastPlayback(track) ? 'PODCAST' : 'MUSIC', 360, 213);

  const coverX = 100;
  const coverY = 258;
  const coverSize = 520;
  const lyricMode = lyric !== undefined && !isPodcastPlayback(track);
  const glowShift = Math.sin(seconds * 0.7) * 14;
  ctx.save();
  ctx.shadowColor = 'rgba(8,76,97,0.45)';
  ctx.shadowBlur = 38;
  ctx.fillStyle = '#084C61';
  ctx.beginPath();
  ctx.roundRect(coverX - 3, coverY - 3, coverSize + 6, coverSize + 6, 32);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(coverX, coverY, coverSize, coverSize, 28);
  ctx.clip();
  if (lyricMode) {
    // The art is replaced by a spacious, animated lyrics stage.
    const panel = ctx.createLinearGradient(coverX, coverY, coverX + 520, coverY + 520);
    panel.addColorStop(0, '#0c2630');
    panel.addColorStop(0.55, '#0b1b22');
    panel.addColorStop(1, '#081218');
    ctx.fillStyle = panel;
    ctx.fillRect(coverX, coverY, coverSize, coverSize);
    const light = ctx.createRadialGradient(360 + glowShift, 470, 12, 360, 500, 390);
    light.addColorStop(0, 'rgba(36,119,143,0.24)');
    light.addColorStop(1, 'rgba(10,36,46,0)');
    ctx.fillStyle = light;
    ctx.fillRect(coverX, coverY, coverSize, coverSize);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9ec7d3';
    ctx.font = '700 19px Arial, sans-serif';
    ctx.fillText(ar ? 'كلمات الأغنية' : 'LIVE LYRICS', 360, 317);
    // Each long Whisper paragraph is divided into timed phrases before
    // drawing. Only the current phrase occupies the artwork area: no scroll,
    // truncation, or overlapping previous/next captions.
    const entrance = Math.min(1, Math.max(0, (lyric?.age ?? 0) / 0.32));
    const ease = 1 - Math.pow(1 - entrance, 3);
    const current = lyric?.current?.trim();
    if (current) {
      ctx.save();
      ctx.textAlign = 'center';
      // Fit by canvas measurement rather than chopping words or drawing
      // beyond the clipped lyric panel. A very long single word scales down.
      let size = 62;
      let lines: string[] = [];
      const maxWidth = 446;
      while (size >= 18) {
        ctx.font = `900 ${size}px Arial, sans-serif`;
        lines = wrapVideoLyric(ctx, current, maxWidth);
        const fitsWidth = lines.every((line) => ctx.measureText(line).width <= maxWidth);
        if (fitsWidth && lines.length <= 4 && lines.length * size * 1.24 <= 310) break;
        size -= 2;
      }
      ctx.font = `900 ${Math.max(18, size)}px Arial, sans-serif`;
      // Avoid elliptical truncation. Every phrase must fit in the lyric panel.
      lines = wrapVideoLyric(ctx, current, maxWidth);
      const lineHeight = Math.max(18, size) * 1.24;
      const center = 522;
      ctx.globalAlpha = Math.max(0.12, ease);
      ctx.translate(0, (1 - ease) * 14);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(50,152,180,0.42)';
      ctx.shadowBlur = 20;
      const top = center - ((lines.length - 1) * lineHeight) / 2;
      drawCenteredLines(ctx, lines, 360, top, lineHeight);
      ctx.restore();
    } else {
      // Instrumental gaps never show stale or future words.
      ctx.font = '900 55px Arial, sans-serif';
      ctx.fillStyle = 'rgba(183,220,231,0.65)';
      ctx.fillText('♪', 360, 535);
    }
    ctx.fillStyle = 'rgba(155,209,221,0.45)';
    ctx.fillRect(298, 738, 124, 2);
  } else if (cover?.complete && cover.naturalWidth > 0) {
    const ratio = Math.max(
      coverSize / cover.naturalWidth,
      coverSize / cover.naturalHeight,
    );
    const imageWidth = cover.naturalWidth * ratio;
    const imageHeight = cover.naturalHeight * ratio;
    ctx.drawImage(
      cover,
      coverX + (coverSize - imageWidth) / 2,
      coverY + (coverSize - imageHeight) / 2,
      imageWidth,
      imageHeight,
    );
  } else {
    const fallback = ctx.createLinearGradient(coverX, coverY, 620, 778);
    fallback.addColorStop(0, '#084C61');
    fallback.addColorStop(1, '#162930');
    ctx.fillStyle = fallback;
    ctx.fillRect(coverX, coverY, coverSize, coverSize);
    if (logo?.complete && logo.naturalWidth > 0) {
      const wordmarkWidth = 370;
      const wordmarkHeight = (wordmarkWidth * logo.naturalHeight) / logo.naturalWidth;
      ctx.drawImage(
        logo,
        360 - wordmarkWidth / 2,
        518 - wordmarkHeight / 2,
        wordmarkWidth,
        wordmarkHeight,
      );
    } else {
      ctx.textAlign = 'center';
      ctx.font = '900 72px Arial, sans-serif';
      ctx.fillStyle = '#f7fafb';
      ctx.fillText('ODDIO', 360, 537);
    }
  }
  ctx.restore();

  // A dedicated title / artist zone: synchronized lyrics never cover metadata.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f7fafb';
  ctx.font = '800 42px Arial, sans-serif';
  const titleLines = wrapText(ctx, track.title, 582, 2);
  drawCenteredLines(ctx, titleLines, 360, titleLines.length > 1 ? 839 : 865, 50);
  ctx.fillStyle = '#acc8d1';
  ctx.font = '600 28px Arial, sans-serif';
  const artist = track.artist?.name || 'Oddio';
  drawCenteredLines(ctx, wrapText(ctx, artist, 570, 1), 360, 946, 35);

  // Metadata is intentionally separate from lyrics: no small subtitle overlay.
  ctx.strokeStyle = 'rgba(105,153,165,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(245, 1027);
  ctx.lineTo(475, 1027);
  ctx.stroke();

  // Lightweight waveform keeps the clip alive without obstructing the text.
  const barCount = 32;
  for (let i = 0; i < barCount; i++) {
    const phase = seconds * 7 + i * 0.73;
    const amplitude =
      10 + Math.abs(Math.sin(phase)) * (12 + Math.sin(i * 0.35) ** 2 * 23);
    ctx.fillStyle = i / barCount <= seconds / Math.max(length, 1) ? '#7cb5c5' : '#284954';
    ctx.beginPath();
    ctx.roundRect(114 + i * 15.3, 1137 - amplitude / 2, 7, amplitude, 4);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f7fafb';
  ctx.font = '700 25px Arial, sans-serif';
  ctx.fillText(
    ar ? 'اسمع النسخة الكاملة على Oddio' : 'LISTEN TO THE FULL VERSION ON ODDIO',
    360,
    1193,
  );
  ctx.font = '22px Arial, sans-serif';
  ctx.fillStyle = '#97bac4';
  ctx.fillText('oddio.online', 360, 1235);
}

/**
 * Audio media seeking is asynchronous on Safari/Chrome: do not start the
 * recorder while the decoder is still seeking/loading the selected excerpt.
 */
async function seekStoryAudio(audio: HTMLAudioElement, seconds: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => finish(false), 12_000);
    const cleanup = () => {
      window.clearTimeout(timer);
      audio.removeEventListener('seeked', check);
      audio.removeEventListener('canplay', check);
      audio.removeEventListener('loadeddata', check);
      audio.removeEventListener('error', failed);
    };
    const finish = (success: boolean) => {
      cleanup();
      if (success) resolve();
      else reject(new Error('Could not prepare audio at the selected second'));
    };
    const check = () => {
      if (
        !audio.seeking &&
        Math.abs(audio.currentTime - seconds) < 0.15 &&
        audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA
      )
        finish(true);
    };
    const failed = () => finish(false);
    audio.addEventListener('seeked', check);
    audio.addEventListener('canplay', check);
    audio.addEventListener('loadeddata', check);
    audio.addEventListener('error', failed);
    try {
      audio.currentTime = seconds;
      check();
    } catch {
      finish(false);
    }
  });
}

/** Wait for decoded media to move; the "playing" event alone is not enough
 * on mobile browsers and can precede the first actual audio samples.
 */
async function waitForStoryAudioAdvance(
  audio: HTMLAudioElement,
  fromSeconds: number,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let frame = 0;
    let settled = false;
    const timeout = window.setTimeout(() => finish(false), 12_000);
    const cleanup = () => {
      window.clearTimeout(timeout);
      window.cancelAnimationFrame(frame);
      audio.removeEventListener('timeupdate', check);
      audio.removeEventListener('error', failed);
    };
    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (success) resolve();
      else reject(new Error('The audio did not start playing. Please try again.'));
    };
    const failed = () => finish(false);
    const check = () => {
      if (hasStoryAudioAdvanced(audio.currentTime, fromSeconds)) finish(true);
    };
    const tick = () => {
      check();
      if (!settled) frame = window.requestAnimationFrame(tick);
    };
    audio.addEventListener('timeupdate', check);
    audio.addEventListener('error', failed);
    tick();
  });
}

async function coverImage(
  url: string | null | undefined,
): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export function StoryClipComposer({
  track,
  onClose,
}: {
  track: CatalogTrack;
  onClose: () => void;
}) {
  const ar = useLocale() === 'ar';
  const currentSeconds = usePlayer((state) =>
    state.track?.id === track.id ? state.currentTime : 0,
  );
  const [measuredDuration, setMeasuredDuration] = useState(0);
  const [loadingAudio, setLoadingAudio] = useState(true);
  const lyricsRef = useRef<Promise<StoryLyricCue[]> | null>(null);
  const duration = measuredDuration || Math.max(0, (track.durationMs || 0) / 1000);
  const [start, setStart] = useState(() =>
    Math.min(Math.floor(currentSeconds), Math.max(0, duration - MAX_CLIP_SECONDS)),
  );
  const [clipLength, setClipLength] = useState(15);
  const [working, setWorking] = useState(false);
  const [percent, setPercent] = useState(0);
  const [storyVideo, setStoryVideo] = useState<{
    file: File;
    compatible: boolean;
  } | null>(null);
  const file = storyVideo?.file;
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [lyricOffset, setLyricOffset] = useState(0);
  const lyricOffsetRef = useRef(0);
  const [previewSeconds, setPreviewSeconds] = useState<number | null>(null);
  const [previewLyrics, setPreviewLyrics] = useState<StoryLyricCue[]>([]);
  const previewRef = useRef<(() => void) | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  const podcast = isPodcastPlayback(track);
  const sharePath = shortStorySharePath(
    ar ? 'ar' : 'en',
    podcast ? 'podcast' : 'track',
    track.id,
  );

  const link = () => canonicalOddioShareUrl(sharePath, window.location.href);
  const audioSrc = `/api/story-audio/${podcast ? 'podcast' : 'track'}/${track.id}`;
  const effectiveLength = Math.min(clipLength, Math.max(1, duration - start));
  const maxStart = Math.max(0, Math.floor(Math.max(0, duration - 0.1) * 10) / 10);
  const changeClipStart = (value: number) => {
    const next =
      Number.isFinite(value) && duration > 0
        ? Math.min(Math.max(0, Math.round(value * 10) / 10), maxStart)
        : 0;
    if (previewRef.current) stopPreview();
    setStart(next);
    setStoryVideo(null);
  };

  useEffect(() => {
    let active = true;
    const audio = new Audio(audioSrc);
    audio.preload = 'metadata';
    const onDuration = () => {
      if (!active) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0)
        setMeasuredDuration(audio.duration);
      setLoadingAudio(false);
    };
    const onError = () => {
      if (active) {
        setLoadingAudio(false);
        setError(ar ? 'تعذر تحميل ملف الصوت' : 'Could not load the audio file.');
      }
    };
    audio.addEventListener('loadedmetadata', onDuration);
    audio.addEventListener('durationchange', onDuration);
    audio.addEventListener('error', onError);
    audio.load();
    return () => {
      active = false;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, [audioSrc, ar]);

  useEffect(() => {
    if (podcast) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8_000);
    lyricsRef.current = fetch(`/api/tracks/${track.id}/synced-lyrics`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) =>
        typeof data?.data?.srt === 'string'
          ? compactLyricCues(parseStorySrt(data.data.srt))
          : [],
      )
      .catch(() => [])
      .then((cues) => {
        if (!controller.signal.aborted) setPreviewLyrics(cues);
        return cues;
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
      lyricsRef.current = null;
    };
  }, [podcast, track.id]);

  // Keep a stable object URL for the generated file. A real <a download>
  // click is more reliable than a synthetic click on a detached element,
  // especially inside mobile Safari, Chrome and in-app browsers.
  useEffect(() => {
    if (!file) {
      setDownloadUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setDownloadUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(
    () => () => {
      cancelRef.current?.();
      previewRef.current?.();
    },
    [],
  );

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError(
        ar
          ? 'انسخ الرابط يدويًا من الحقل الموجود تحت'
          : 'Copy the link manually from the field below.',
      );
    }
  };

  const stopPreview = () => {
    previewRef.current?.();
    setPreviewing(false);
    setPreviewSeconds(null);
  };

  const togglePreview = () => {
    if (previewRef.current) {
      stopPreview();
      return;
    }
    setError('');
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = audioSrc;
    // Set the initial position and call play in the tap, including on cold media.
    audio.currentTime = start;
    const dispose = () => {
      previewRef.current = null;
      setPreviewSeconds(null);
      setPreviewing(false);
      clearTimeout(timer);
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
    const onError = () => {
      if (previewRef.current !== dispose) return;
      stopPreview();
      setError(ar ? 'تعذر تشغيل معاينة المقطع' : 'Could not preview this excerpt.');
    };
    const timer = window.setTimeout(onError, 15_000);
    previewRef.current = dispose;
    audio.onended = stopPreview;
    audio.onerror = onError;
    audio.ontimeupdate = () => {
      setPreviewSeconds(audio.currentTime);
      if (audio.currentTime >= start + effectiveLength) stopPreview();
    };
    setPreviewing(true);
    void audio.play().then(() => clearTimeout(timer), onError);
  };

  async function createClip() {
    setError('');
    setWorking(true);
    setPercent(0);
    setStoryVideo(null);
    stopPreview();
    let audio: HTMLAudioElement | null = null;
    let context: AudioContext | null = null;
    let recorder: MediaRecorder | null = null;
    let raf = 0;
    let timeout = 0;
    let stream: MediaStream | null = null;
    try {
      if (
        typeof MediaRecorder === 'undefined' ||
        typeof HTMLCanvasElement.prototype.captureStream !== 'function'
      ) {
        throw new Error(
          ar
            ? 'المتصفح ده مش بيدعم تسجيل فيديو الستوري. جرّب متصفح أحدث.'
            : 'This browser cannot record a Story video. Try another modern browser.',
        );
      }
      context = new AudioContext();
      await context.resume();
      const canvas = document.createElement('canvas');
      canvas.width = STORY_WIDTH;
      canvas.height = STORY_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const [cover, logo] = await Promise.all([
        coverImage(track.artwork.url),
        coverImage('/oddio-gradient-play-logo.png'),
      ]);
      audio = document.createElement('audio');
      audio.preload = 'auto';
      audio.src = audioSrc;
      const recordingAudio = audio;
      await new Promise<void>((resolve, reject) => {
        const settle = (loaded: boolean) => {
          clearTimeout(timer);
          recordingAudio.onloadedmetadata = null;
          recordingAudio.onerror = null;
          if (loaded) resolve();
          else reject(new Error('Could not load the audio source'));
        };
        const timer = window.setTimeout(() => settle(false), 15_000);
        recordingAudio.onloadedmetadata = () => settle(true);
        recordingAudio.onerror = () => settle(false);
        recordingAudio.load();
      });
      await seekStoryAudio(recordingAudio, start);
      const lyricCues = (await lyricsRef.current) ?? [];
      // Keep lyrics on the same absolute media clock used by exported audio.
      // A clip beginning at 1:20 must show the 1:20 cue, not the 0:00 cue.
      const exportLyricOffset = lyricOffsetRef.current;
      const source = context.createMediaElementSource(audio);
      const destination = context.createMediaStreamDestination();
      source.connect(destination);
      await context.resume();
      // Warm the real browser audio decoder and the WebAudio→MediaRecorder
      // connection BEFORE the recorder's first timestamp. Without this, some
      // browsers output several seconds of silent encoded audio at the start.
      await recordingAudio.play();
      // Decoder startup can take seconds on Safari; a fixed 320ms wait did
      // not guarantee that any audio had actually been decoded.
      await waitForStoryAudioAdvance(recordingAudio, start);
      recordingAudio.pause();
      await seekStoryAudio(recordingAudio, start);
      await context.resume();
      // Paint a complete frame before capture. Safari/Chromium may otherwise
      // encode a black leading frame while canvas capture initializes.
      drawStory(
        ctx,
        track,
        cover,
        logo,
        0,
        effectiveLength,
        ar,
        lyricCues.length
          ? storyLyricFrame(lyricCues, start, exportLyricOffset)
          : undefined,
      );
      const captured = canvas.captureStream(0);
      const canvasTrack = captured.getVideoTracks()[0] as
        (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
      const manuallyPaced = typeof canvasTrack?.requestFrame === 'function';
      // Older browsers don't expose requestFrame; use native 24fps capture.
      stream = manuallyPaced ? captured : canvas.captureStream(24);
      if (!manuallyPaced) captured.getTracks().forEach((item) => item.stop());
      const frameTrack = manuallyPaced
        ? canvasTrack
        : (stream.getVideoTracks()[0] as
            (MediaStreamTrack & { requestFrame?: () => void }) | undefined);
      frameTrack?.requestFrame?.();
      for (const item of destination.stream.getAudioTracks()) stream.addTrack(item);
      const mime = selectStoryVideoType((type) => MediaRecorder.isTypeSupported(type));
      if (!mime) throw new Error('No compatible video encoder in this browser');
      recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 2_200_000,
      });
      const chunks: Blob[] = [];
      const videoRecorder = recorder;
      let reportedMime = '';
      const generated = await new Promise<{ file: File; compatible: boolean }>(
        (resolve, reject) => {
          let finished = false;
          const stop = (failure?: Error) => {
            if (finished) return;
            finished = true;
            if (raf) cancelAnimationFrame(raf);
            recordingAudio.onplaying = null;
            recordingAudio.onwaiting = null;
            recordingAudio.onended = null;
            recordingAudio.onerror = null;
            if (failure) reject(failure);
            if (videoRecorder.state !== 'inactive') videoRecorder.stop();
            recordingAudio.pause();
          };
          const failed = () =>
            new Error(
              ar
                ? 'تعذر تسجيل المقطع كاملًا. جرّب تاني.'
                : 'Could not record the full excerpt. Try again.',
            );
          cancelRef.current = () => stop(failed());
          const target = Math.min(start + effectiveLength, recordingAudio.duration);
          const length = target - start;
          if (!(length > 0)) {
            stop(failed());
            return;
          }
          let lastFrameAt = Number.NEGATIVE_INFINITY;
          let lastProgress = -1;
          let drawingStarted = false;
          const draw = (timestamp = performance.now()) => {
            if (finished) return;
            // Don't timestamp a video while iOS still reports "playing" but
            // hasn't advanced the media clock: that was the frozen/silent
            // two-second pre-roll in the exported video.
            if (videoRecorder.state === 'inactive') {
              if (
                recordingAudio.paused ||
                recordingAudio.seeking ||
                !hasStoryAudioAdvanced(recordingAudio.currentTime, start)
              ) {
                raf = requestAnimationFrame(draw);
                return;
              }
              try {
                videoRecorder.start(500);
                reportedMime = videoRecorder.mimeType;
                frameTrack?.requestFrame?.();
              } catch {
                stop(new Error('Video encoding failed'));
                return;
              }
            }
            const position = Math.min(target, recordingAudio.currentTime);
            const seconds = Math.max(0, position - start);
            if (shouldPaintStoryFrame(timestamp, lastFrameAt)) {
              lastFrameAt = timestamp;
              drawStory(
                ctx,
                track,
                cover,
                logo,
                seconds,
                length,
                ar,
                lyricCues.length
                  ? storyLyricFrame(lyricCues, position, exportLyricOffset)
                  : undefined,
              );
              frameTrack?.requestFrame?.();
              // Avoid a full React dialog rerender on every animation frame.
              const progress = Math.round((100 * seconds) / length);
              if (progress !== lastProgress) {
                lastProgress = progress;
                setPercent(progress);
              }
            }
            if (position >= target) stop();
            else raf = requestAnimationFrame(draw);
          };
          videoRecorder.ondataavailable = (event) => {
            if (event.data.size) {
              if (chunks.length === 0)
                reportedMime = videoRecorder.mimeType || reportedMime;
              chunks.push(event.data);
            }
          };
          videoRecorder.onerror = () => stop(new Error('Video encoding failed'));
          videoRecorder.onstop = () => {
            if (!chunks.length)
              return reject(new Error('The video could not be recorded'));
            try {
              const { type, extension, compatible } = describeStoryVideo(
                chunks[0]?.type || '',
                reportedMime,
                mime,
              );
              resolve({
                file: new File(
                  chunks,
                  `oddio-story-${track.id.slice(0, 8)}.${extension}`,
                  { type },
                ),
                compatible,
              });
            } catch (cause) {
              reject(cause);
            }
          };
          recordingAudio.onplaying = () => {
            if (videoRecorder.state === 'paused') {
              videoRecorder.resume();
            } else if (!drawingStarted) {
              drawingStarted = true;
              draw();
            }
          };
          recordingAudio.onwaiting = () => {
            if (videoRecorder.state === 'recording') videoRecorder.pause();
          };
          recordingAudio.onended = () =>
            stop(recordingAudio.currentTime >= target - 0.05 ? undefined : failed());
          recordingAudio.onerror = () => stop(failed());
          timeout = window.setTimeout(() => stop(failed()), (length + 18) * 1000);
          void recordingAudio.play().catch(() => {
            stop(
              new Error(
                ar
                  ? 'المتصفح منع تشغيل الصوت أثناء التسجيل'
                  : 'Browser blocked audio playback while recording.',
              ),
            );
          });
        },
      );
      if (generated.file.size < 1000) throw new Error('The recorded file is empty');
      setStoryVideo(generated);
      setPercent(100);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create a Story clip.');
    } finally {
      if (raf) cancelAnimationFrame(raf);
      if (timeout) clearTimeout(timeout);
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      if (stream) stream.getTracks().forEach((item) => item.stop());
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      if (context) void context.close();
      cancelRef.current = null;
      setWorking(false);
    }
  }

  function download() {
    // Used only as a fallback after native share fails. The visible Download
    // control below is a real anchor and does not need JavaScript to click.
    if (!downloadUrl || !file) return;
    const anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.download = file.name;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function shareFile() {
    if (!file) return;
    // Start native sharing in the tap; the link sticker uses Copy link.
    try {
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({ files: [file], title: track.title });
      } else {
        download();
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') download();
    }
  }

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/85 p-3 backdrop-blur-lg sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !working) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="oddio-story-clip-title"
        className="flex max-h-[92dvh] w-full max-w-[780px] flex-col overflow-y-auto rounded-3xl border border-white/20 bg-[#171f23] p-4 text-white shadow-2xl sm:p-6"
        dir={ar ? 'rtl' : 'ltr'}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 id="oddio-story-clip-title" className="text-xl font-black">
              {ar ? 'شارك مقطع على Instagram Story' : 'Share an Instagram Story clip'}
            </h2>
            <p className="mt-1 text-xs text-white/60">
              {ar
                ? 'اختار جزء صغير من التسجيل وصدّره كفيديو رأسي بالصوت.'
                : 'Choose a short audio excerpt and export a vertical Story video.'}
            </p>
          </div>
          <button
            type="button"
            disabled={working}
            onClick={onClose}
            aria-label={ar ? 'إغلاق' : 'Close'}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="grid gap-5 sm:grid-cols-[190px_minmax(0,1fr)]">
          <div className="relative mx-auto aspect-[9/16] w-[155px] max-w-full overflow-hidden rounded-2xl border border-[#285b6a]/50 bg-[radial-gradient(ellipse_at_50%_35%,#173c49,#101a1f_55%,#080d10)] p-3 text-center shadow-lg sm:w-full">
            <div className="mb-3 flex items-center justify-center gap-1.5" dir="ltr">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/oddio-gradient-play-logo.png"
                alt="Oddio"
                className="h-auto w-24 object-contain"
              />
            </div>
            <p className="mb-3 text-[9px] font-semibold uppercase tracking-widest text-[#b9dce3]">
              {podcast ? 'PODCAST' : 'MUSIC'}
            </p>
            {!podcast && previewLyrics.length > 0 ? (
              <div className="mx-auto flex aspect-square w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border border-[#38798a]/60 bg-[radial-gradient(ellipse_at_50%_40%,#174251,#091820)] px-2 py-3">
                <span className="text-[8px] font-bold tracking-[0.2em] text-[#9acbd9]">
                  LIVE LYRICS
                </span>
                <p
                  dir="auto"
                  className="line-clamp-4 w-full break-words text-center text-[clamp(13px,3vw,20px)] font-black leading-snug text-white"
                >
                  {storyLyricAt(previewLyrics, previewSeconds ?? start, lyricOffset) ||
                    '♪'}
                </p>
                <span className="text-[9px] text-[#8bbbc9]">— ODDIO —</span>
              </div>
            ) : track.artwork.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={track.artwork.url}
                alt=""
                className="mx-auto aspect-square w-full rounded-lg border border-[#38798a]/60 object-cover"
              />
            ) : (
              <div className="mx-auto flex aspect-square w-full items-center justify-center rounded-lg border border-[#38798a]/60 bg-[radial-gradient(circle_at_center,#173c49,#084c61)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/oddio-gradient-play-logo.png"
                  alt="Oddio artwork"
                  className="h-auto w-[82%] object-contain"
                />
              </div>
            )}
            <p
              dir="auto"
              className="mt-3 line-clamp-2 break-words text-xs font-extrabold leading-snug text-white"
            >
              {track.title}
            </p>
            <p dir="auto" className="mt-1 truncate text-[10px] text-[#acc8d1]">
              {track.artist?.name || 'Oddio'}
            </p>
            <div className="absolute inset-x-2 bottom-3 text-[9px] font-bold text-[#97bac4]">
              oddio.online
            </div>
          </div>
          <div className="min-w-0 space-y-4">
            <div>
              <label
                htmlFor="oddio-clip-start"
                className="mb-2 block text-sm font-semibold"
              >
                {ar ? 'بداية المقطع' : 'Clip start'} — {formatTime(start)}
              </label>
              <input
                id="oddio-clip-start"
                type="range"
                min={0}
                max={maxStart}
                value={Math.min(start, maxStart)}
                step={0.1}
                disabled={working || duration <= 0}
                aria-valuetext={formatTime(start)}
                onPointerDown={() => {
                  // Stop preview once at drag start; don't tear down audio
                  // repeatedly while the thumb is moving.
                  if (previewRef.current) stopPreview();
                }}
                onInput={(event) => changeClipStart(Number(event.currentTarget.value))}
                onChange={(event) => changeClipStart(Number(event.currentTarget.value))}
                className="w-full cursor-pointer touch-none accent-[#084c61]"
              />
              <div className="flex justify-between text-[11px] text-white/50" dir="ltr">
                <span>0:00</span>
                <span>{loadingAudio ? '…' : formatTime(duration)}</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  disabled={working || duration <= 0 || start <= 0}
                  onClick={() => changeClipStart(start - 5)}
                  className="min-h-10 rounded-lg border border-white/20 px-3 text-xs font-semibold hover:bg-white/10 disabled:opacity-40"
                  aria-label={
                    ar ? 'رجّع بداية المقطع 5 ثواني' : 'Move clip start back five seconds'
                  }
                >
                  −5s
                </button>
                <label className="flex min-w-0 flex-1 items-center justify-center gap-2 text-xs text-white/70">
                  <span>{ar ? 'البداية بالثانية' : 'Start second'}</span>
                  <input
                    type="number"
                    min={0}
                    max={maxStart}
                    step={0.1}
                    inputMode="decimal"
                    value={Math.min(start, maxStart)}
                    disabled={working || duration <= 0}
                    onChange={(event) => {
                      if (event.currentTarget.value !== '')
                        changeClipStart(Number(event.currentTarget.value));
                    }}
                    className="min-h-10 w-20 rounded-lg border border-white/20 bg-[#141d22] px-2 text-center text-sm text-white"
                    aria-label={ar ? 'ثانية بداية المقطع' : 'Clip start in seconds'}
                  />
                </label>
                <button
                  type="button"
                  disabled={working || duration <= 0 || start >= maxStart}
                  onClick={() => changeClipStart(start + 5)}
                  className="min-h-10 rounded-lg border border-white/20 px-3 text-xs font-semibold hover:bg-white/10 disabled:opacity-40"
                  aria-label={
                    ar
                      ? 'قدّم بداية المقطع 5 ثواني'
                      : 'Move clip start forward five seconds'
                  }
                >
                  +5s
                </button>
              </div>
            </div>
            {!podcast && previewLyrics.length > 0 ? (
              <div className="space-y-2 rounded-xl border border-white/15 bg-white/[0.035] p-3">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="oddio-story-lyric-offset"
                    className="text-sm font-semibold"
                  >
                    {ar ? 'مزامنة الكلمات مع الصوت' : 'Sync lyrics with audio'}
                  </label>
                  <span className="text-xs font-bold text-[#a4d6e3]" dir="ltr">
                    {lyricOffset > 0 ? '+' : ''}
                    {lyricOffset.toFixed(1)}s
                  </span>
                </div>
                <input
                  id="oddio-story-lyric-offset"
                  type="range"
                  min={-8}
                  max={8}
                  step={0.1}
                  value={lyricOffset}
                  disabled={working}
                  onChange={(event) => {
                    const next = Number(event.currentTarget.value);
                    lyricOffsetRef.current = next;
                    setLyricOffset(next);
                    setStoryVideo(null);
                  }}
                  className="w-full accent-[#084c61]"
                />
                <div className="flex items-center gap-2 rounded-lg border border-[#285b6a] bg-[#10232b] p-2">
                  <button
                    type="button"
                    disabled={working || lyricOffset <= -8}
                    onClick={() => {
                      const next = Math.max(-8, Number((lyricOffset - 0.1).toFixed(1)));
                      lyricOffsetRef.current = next;
                      setLyricOffset(next);
                      setStoryVideo(null);
                    }}
                    className="min-h-9 rounded-lg bg-white/10 px-3 text-xs font-bold disabled:opacity-40"
                  >
                    −0.1s
                  </button>
                  <label className="flex min-w-0 flex-1 items-center justify-center gap-2 text-xs text-white/70">
                    {ar ? 'تصحيح (ثانية)' : 'Offset (sec)'}
                    <input
                      type="number"
                      min={-8}
                      max={8}
                      step={0.1}
                      inputMode="decimal"
                      value={lyricOffset}
                      disabled={working}
                      onChange={(event) => {
                        const raw = Number(event.currentTarget.value);
                        if (!Number.isFinite(raw)) return;
                        const next = Math.max(-8, Math.min(8, Math.round(raw * 10) / 10));
                        lyricOffsetRef.current = next;
                        setLyricOffset(next);
                        setStoryVideo(null);
                      }}
                      className="min-h-9 w-20 rounded-lg border border-[#4c7f8e] bg-[#0b171c] px-2 text-center text-sm font-bold text-white"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={working || lyricOffset >= 8}
                    onClick={() => {
                      const next = Math.min(8, Number((lyricOffset + 0.1).toFixed(1)));
                      lyricOffsetRef.current = next;
                      setLyricOffset(next);
                      setStoryVideo(null);
                    }}
                    className="min-h-9 rounded-lg bg-white/10 px-3 text-xs font-bold disabled:opacity-40"
                  >
                    +0.1s
                  </button>
                </div>
                <div className="flex justify-between gap-2 text-[11px] text-white/60">
                  <span>{ar ? 'قدّم الكلمات' : 'Earlier words'}</span>
                  <button
                    type="button"
                    disabled={working || lyricOffset === 0}
                    onClick={() => {
                      lyricOffsetRef.current = 0;
                      setLyricOffset(0);
                      setStoryVideo(null);
                    }}
                    className="rounded border border-white/20 px-2 py-1 disabled:opacity-40"
                  >
                    {ar ? 'إعادة ضبط' : 'Reset'}
                  </button>
                  <span>{ar ? 'أخّر الكلمات' : 'Later words'}</span>
                </div>
                <p
                  dir="auto"
                  className="min-h-9 rounded-lg bg-[#102b34] px-3 py-2 text-center text-sm text-white"
                >
                  {storyLyricAt(previewLyrics, previewSeconds ?? start, lyricOffset) ||
                    (ar ? 'لا توجد كلمات في هذه اللحظة' : 'No lyric at this moment')}
                </p>
                <p className="text-xs leading-5 text-white/60">
                  {ar
                    ? 'شغّل معاينة الصوت، وحرّك المؤشر يمين أو شمال لحد الكلمات ما تطابق الغناء. التعديل هيتطبق على الفيديو الجديد.'
                    : 'Play the audio preview, then adjust the slider until the line matches the vocals. Your correction is used in the next exported video.'}
                </p>
              </div>
            ) : null}
            <div className="flex items-center gap-3">
              <label htmlFor="oddio-clip-length" className="text-sm font-semibold">
                {ar ? 'المدة' : 'Duration'}
              </label>
              <select
                id="oddio-clip-length"
                value={clipLength}
                disabled={working}
                onChange={(event) => {
                  stopPreview();
                  setClipLength(Number(event.target.value));
                  setStoryVideo(null);
                }}
                className="rounded-xl border border-white/20 bg-[#1a272c] px-3 py-2 text-sm text-white"
              >
                <option value={5}>5 {ar ? 'ثواني' : 'seconds'}</option>
                <option value={10}>10 {ar ? 'ثواني' : 'seconds'}</option>
                <option value={15}>15 {ar ? 'ثانية' : 'seconds'}</option>
                <option value={30}>30 {ar ? 'ثانية' : 'seconds'}</option>
              </select>
              <button
                type="button"
                onClick={togglePreview}
                disabled={working || duration <= 0}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/20 px-3 text-xs hover:bg-white/10"
              >
                {previewing ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {previewing
                  ? ar
                    ? 'إيقاف'
                    : 'Stop'
                  : ar
                    ? 'معاينة الصوت'
                    : 'Preview audio'}
              </button>
            </div>
            <button
              type="button"
              disabled={working || duration <= 0}
              onClick={createClip}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#084c61] px-4 text-sm font-bold text-white transition hover:bg-[#0b6078] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Instagram className="h-5 w-5" />{' '}
              {working
                ? ar
                  ? `جاري تجهيز الفيديو… ${percent}%`
                  : `Recording… ${percent}%`
                : ar
                  ? 'جهّز فيديو الستوري'
                  : 'Create Story video'}
            </button>
            {file ? (
              <div className="space-y-2">
                <p className="text-xs text-[#b9dce3]">
                  {storyVideo?.compatible
                    ? ar
                      ? 'الفيديو MP4 بترميز H.264 وAAC، وتقدر تشاركه.'
                      : 'MP4 with H.264 video and AAC audio, ready to share.'
                    : ar
                      ? 'تقدر تنزّل الفيديو، بس إنستجرام ممكن ما يقبلش الترميز ده. لو رفضه، حوّله لـ MP4 بترميز H.264 وAAC.'
                      : 'You can download this video, but Instagram may not accept its encoding. If it does not, convert it to MP4 with H.264 and AAC.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={shareFile}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3 text-xs font-bold text-[#21152e]"
                  >
                    <Instagram className="h-4 w-4" />
                    {ar ? 'مشاركة الفيديو' : 'Share video'}
                  </button>
                  {downloadUrl ? (
                    <>
                      <a
                        href={downloadUrl}
                        download={file.name}
                        className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-3 text-xs font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#78b8c8]"
                      >
                        <Download className="h-4 w-4" />
                        {ar ? 'تنزيل الفيديو' : 'Download video'}
                      </a>
                      <a
                        href={downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-3 text-xs font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#78b8c8]"
                      >
                        {ar ? 'فتح الفيديو للحفظ' : 'Open video to save'}
                      </a>
                    </>
                  ) : null}
                </div>
              </div>
            ) : null}
            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-red-400/30 bg-red-500/10 p-2 text-xs text-red-200"
              >
                {error}
              </p>
            ) : null}
            <div className="space-y-2 rounded-xl border border-white/15 bg-white/[0.045] p-3">
              <h3 className="text-sm font-bold">
                {ar ? 'الرابط اللي هيتحط على الستوري' : 'Clickable Story link'}
              </h3>
              <input
                readOnly
                value={typeof window === 'undefined' ? sharePath : link()}
                onFocus={(event) => event.currentTarget.select()}
                aria-label={ar ? 'رابط التسجيل الكامل' : 'Full audio URL'}
                dir="ltr"
                className="w-full min-w-0 rounded-lg border border-white/15 bg-black/30 p-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#285b6a]/50 px-3 text-xs font-bold hover:bg-white/10"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? (ar ? 'اتنسخ' : 'Copied') : ar ? 'انسخ الرابط' : 'Copy link'}
              </button>
              <p className="text-xs leading-5 text-white/65">
                {ar
                  ? 'افتح الفيديو في Instagram Story، واضغط Stickers ثم Link والصق الرابط. رابط قابل للضغط ما ينفعش نضيفه تلقائيًا من الموقع بسبب قيود Instagram.'
                  : 'Open the video in Instagram Stories, then tap Stickers → Link and paste this URL. Instagram does not let websites insert a tappable Link sticker automatically.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
