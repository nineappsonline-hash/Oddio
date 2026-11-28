'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Instagram, Pause, Play, X } from 'lucide-react';
import type { CatalogTrack } from '@/lib/data/queries';
import { isPodcastPlayback } from '@/lib/podcast-playback';
import { canonicalOddioShareUrl } from '@/lib/share-url';
import { describeStoryVideo, selectStoryVideoType } from '@/lib/story-video-format';
import { clampStoryStart, shouldPaintStoryFrame } from '@/lib/story-clip-timing';
import { useLocale } from '@/i18n/use-translator';
import { usePlayer } from '@/lib/player-store';

const STORY_WIDTH = 720;
const STORY_HEIGHT = 1280;
const MAX_CLIP_SECONDS = 30;

type LyricCue = { start: number; end: number; text: string };

function parseStorySrt(value: string): LyricCue[] {
  return value
    .replace(/\r/g, '')
    .trim()
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block.split('\n');
      const index = lines.findIndex((line) => line.includes('-->'));
      if (index < 0) return [];
      const parseTime = (input: string) => {
        const match = input.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/);
        return match
          ? Number(match[1] || 0) * 3600 +
              Number(match[2]) * 60 +
              Number(match[3]) +
              Number((match[4] ?? '0').padEnd(3, '0').slice(0, 3)) / 1000
          : NaN;
      };
      const [from, to] = (lines[index] ?? '').split('-->');
      const start = parseTime(from || '');
      const end = parseTime(to || '');
      const text = lines
        .slice(index + 1)
        .join(' ')
        .replace(/<[^>]*>/g, '')
        .trim();
      return Number.isFinite(start) && Number.isFinite(end) && end > start && text
        ? [{ start, end, text }]
        : [];
    });
}

function formatTime(value: number): string {
  const total = Math.max(0, Math.floor(value));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (context.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
    if (lines.length >= maxLines - 1) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function drawStory(
  ctx: CanvasRenderingContext2D,
  track: CatalogTrack,
  cover: HTMLImageElement | null,
  seconds: number,
  length: number,
  ar: boolean,
  lyric?: string,
) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#102a33');
  bg.addColorStop(0.46, '#10121e');
  bg.addColorStop(1, '#07090f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  const halo = ctx.createRadialGradient(360, 450, 20, 360, 450, 500);
  halo.addColorStop(0, 'rgba(8,76,97,.45)');
  halo.addColorStop(1, 'rgba(8,76,97,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  const x = 85,
    y = 255,
    size = 550;
  ctx.save();
  ctx.shadowColor = 'rgba(8,76,97,.5)';
  ctx.shadowBlur = 65;
  ctx.fillStyle = '#15242b';
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 6, size + 12, size + 12, 30);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 26);
  ctx.clip();
  if (cover && cover.complete && cover.naturalWidth) {
    const scale = Math.max(size / cover.naturalWidth, size / cover.naturalHeight);
    const w = cover.naturalWidth * scale,
      h = cover.naturalHeight * scale;
    ctx.drawImage(cover, x + (size - w) / 2, y + (size - h) / 2, w, h);
  } else {
    const glow = ctx.createRadialGradient(360, 480, 30, 360, 480, 390);
    glow.addColorStop(0, '#11d4f8');
    glow.addColorStop(0.48, '#084c61');
    glow.addColorStop(1, '#12242a');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, size, size);
    ctx.beginPath();
    ctx.strokeStyle = '#ffffffbd';
    ctx.lineWidth = 9;
    for (let p = 0; p <= 360; p += 5) {
      const xx = 180 + p;
      const yy = 535 + Math.sin(p / 43) * 75 * Math.sin((Math.PI * p) / 360);
      if (p === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#38798a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(x - 5, y - 5, size + 10, size + 10, 30);
  ctx.stroke();

  ctx.fillStyle = '#b9dce3';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillText(
    isPodcastPlayback(track) ? 'ODDIO  /  PODCAST' : 'ODDIO  /  MUSIC',
    360,
    158,
  );

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 42px Arial, sans-serif';
  const titleLines = wrapText(ctx, track.title, 590, 2);
  // The right-to-left title is drawn in the center with the same alignment.
  titleLines.forEach((line, i) => ctx.fillText(line, 360, 900 + i * 52));
  ctx.fillStyle = '#b6cbd1';
  ctx.font = '27px Arial, sans-serif';
  const artist = track.artist?.name || 'Oddio';
  ctx.fillText(artist.slice(0, 65), 360, 1015);

  if (lyric) {
    ctx.fillStyle = 'rgba(10,7,20,.87)';
    ctx.beginPath();
    ctx.roundRect(50, 947, 620, 110, 20);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    wrapText(ctx, lyric, 570, 2).forEach((line, i) =>
      ctx.fillText(line, 360, 987 + i * 37),
    );
  }

  // Animated audio bars and excerpt progress.
  for (let i = 0; i < 37; i++) {
    const phase = seconds * 7 + i * 0.71;
    const amplitude =
      10 + Math.abs(Math.sin(phase)) * (14 + Math.sin(i * 0.37) ** 2 * 32);
    ctx.fillStyle = i / 37 <= seconds / Math.max(length, 1) ? '#89c3d1' : '#28505b';
    ctx.beginPath();
    ctx.roundRect(117 + i * 13.1, 1083 - amplitude / 2, 7, amplitude, 4);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.fillText(
    ar ? 'اسمع التسجيل كامل على Oddio' : 'LISTEN TO THE FULL TRACK ON ODDIO',
    360,
    1180,
  );
  ctx.font = '24px Arial, sans-serif';
  ctx.fillStyle = '#91adb5';
  ctx.fillText('oddio.online  •  LINK IN STORY', 360, 1222);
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
  const lyricsRef = useRef<Promise<LyricCue[]> | null>(null);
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
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const previewRef = useRef<(() => void) | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const fileUrl = useRef<string | null>(null);
  const podcast = isPodcastPlayback(track);
  const sharePath = podcast
    ? `/${ar ? 'ar' : 'en'}/podcasts/episodes/${track.id}`
    : `/${ar ? 'ar' : 'en'}/tracks/${track.id}-${track.slug}`;

  const link = () => {
    const url = new URL(canonicalOddioShareUrl(sharePath, window.location.href));
    url.searchParams.set('utm_source', 'instagram');
    url.searchParams.set('utm_medium', 'story');
    url.searchParams.set('utm_campaign', 'oddio_clip');
    return url.toString();
  };
  const audioSrc = `/api/story-audio/${podcast ? 'podcast' : 'track'}/${track.id}`;
  const effectiveLength = Math.min(clipLength, Math.max(1, duration - start));
  const maxStart = Math.max(0, Math.floor(duration - 1));
  const changeClipStart = (value: number) => {
    const next = clampStoryStart(value, duration);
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
        typeof data?.data?.srt === 'string' ? parseStorySrt(data.data.srt) : [],
      )
      .catch(() => [])
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
      lyricsRef.current = null;
    };
  }, [podcast, track.id]);

  useEffect(
    () => () => {
      cancelRef.current?.();
      previewRef.current?.();
      if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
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
      const cover = await coverImage(track.artwork.url);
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
      audio.currentTime = start;
      if (audio.seeking || Math.abs(audio.currentTime - start) >= 0.15) {
        await new Promise<void>((resolve, reject) => {
          const onSeek = () => {
            clearTimeout(timer);
            if (Math.abs(recordingAudio.currentTime - start) < 0.15) resolve();
            else reject(new Error('Could not reach the selected clip start'));
          };
          const timer = window.setTimeout(() => {
            recordingAudio.removeEventListener('seeked', onSeek);
            reject(new Error('Could not reach the selected clip start'));
          }, 12_000);
          recordingAudio.addEventListener('seeked', onSeek, { once: true });
        });
      }
      const lyricCues = await lyricsRef.current;
      const lyricAt = (position: number) =>
        lyricCues?.find((cue) => cue.start <= position && position < cue.end)?.text;
      const source = context.createMediaElementSource(audio);
      const destination = context.createMediaStreamDestination();
      source.connect(destination);
      // Paint a complete frame before capture. Safari/Chromium may otherwise
      // encode a black leading frame while canvas capture initializes.
      drawStory(ctx, track, cover, 0, effectiveLength, ar, lyricAt(start));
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
          const draw = (timestamp = performance.now()) => {
            if (finished) return;
            const position = Math.min(target, recordingAudio.currentTime);
            const seconds = Math.max(0, position - start);
            if (shouldPaintStoryFrame(timestamp, lastFrameAt)) {
              lastFrameAt = timestamp;
              drawStory(ctx, track, cover, seconds, length, ar, lyricAt(position));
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
            try {
              if (videoRecorder.state === 'inactive') {
                // First captured frame must already be a valid image; explicitly
                // submit it immediately after the encoder starts as well.
                videoRecorder.start(500);
                reportedMime = videoRecorder.mimeType;
                frameTrack?.requestFrame?.();
                draw();
              } else if (videoRecorder.state === 'paused') {
                videoRecorder.resume();
              }
            } catch {
              stop(new Error('Video encoding failed'));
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
    if (!file) return;
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    const url = URL.createObjectURL(file);
    fileUrl.current = url;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.name;
    anchor.click();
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
          <div className="relative mx-auto aspect-[9/16] w-[155px] max-w-full overflow-hidden rounded-2xl border border-[#285b6a]/50 bg-[radial-gradient(circle_at_50%_35%,#084c61,#12242a_65%,#080b0d)] p-3 shadow-lg sm:w-full">
            <p className="mb-3 text-center text-[10px] font-bold uppercase tracking-widest text-[#b9dce3]">
              ODDIO / {podcast ? 'PODCAST' : 'MUSIC'}
            </p>
            {track.artwork.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={track.artwork.url}
                alt=""
                className="mx-auto aspect-square w-full rounded-xl border border-white/15 object-cover"
              />
            ) : (
              <div className="mx-auto aspect-square w-full rounded-xl bg-[#084c61]" />
            )}
            <p dir="auto" className="mt-3 line-clamp-3 text-center text-sm font-black">
              {track.title}
            </p>
            <p dir="auto" className="mt-1 truncate text-center text-[10px] text-white/60">
              {track.artist?.name}
            </p>
            <div className="absolute inset-x-2 bottom-3 text-center text-[10px] font-bold">
              oddio.online
              <br />
              <span className="text-[#91c3d1]">LINK IN STORY</span>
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
                step={1}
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
                  <span>{ar ? 'الثانية' : 'Second'}</span>
                  <input
                    type="number"
                    min={0}
                    max={maxStart}
                    step={1}
                    inputMode="numeric"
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
                  <button
                    type="button"
                    onClick={download}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-3 text-xs"
                  >
                    <Download className="h-4 w-4" />
                    {ar ? 'تنزيل الفيديو' : 'Download video'}
                  </button>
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
