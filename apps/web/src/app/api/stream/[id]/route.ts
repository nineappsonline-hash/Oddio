import fs from 'node:fs';
import { NextResponse } from 'next/server';
import { verifyPlaybackToken } from '@/lib/auth/token';
import { getViewer } from '@/lib/auth/session';
import { objectKeyToPath, readDb } from '@/lib/data/db';
import { accessForTrack } from '@/lib/data/queries';
import { loadStreamAsset } from '@/lib/data/supabase-store';
import { evaluateTrackAccess } from '@ai-music/db';
import { demoMode } from '@/lib/env';
import { presignR2Get, presignR2OriginalGet } from '@/lib/storage/r2-presign';
import { streamFromNativeR2 } from '@/lib/storage/r2-bound-stream';

export const runtime = 'nodejs';

const AUDIO_ERROR_HEADERS = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
} as const;

function contentTypeFor(format: string): string {
  switch (format) {
    case 'flac':
      return 'audio/flac';
    case 'wav':
      return 'audio/wav';
    case 'aiff':
      return 'audio/aiff';
    default:
      return 'audio/mpeg';
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const token = url.searchParams.get('token') ?? undefined;
  const tokenTrackId = verifyPlaybackToken(token);
  if (!tokenTrackId || tokenTrackId !== id) {
    return NextResponse.json(
      {
        error: { code: 'expired_token', message: 'Playback link is invalid or expired.' },
      },
      { status: 403, headers: AUDIO_ERROR_HEADERS },
    );
  }

  const viewer = await getViewer();
  if (!demoMode) {
    const result = await loadStreamAsset(id);
    if (!result?.audio) {
      return NextResponse.json(
        { error: { code: 'not_found', message: 'Audio not found.' } },
        { status: 404, headers: AUDIO_ERROR_HEADERS },
      );
    }
    const access = evaluateTrackAccess(
      result.track,
      viewer,
      new Date(),
      result.track.artistOwnerId,
    );
    if (!access.allowed) {
      return NextResponse.json(
        { error: { code: 'playback_denied', message: 'Playback is not authorized.' } },
        { status: 403, headers: AUDIO_ERROR_HEADERS },
      );
    }
    const audio = result.audio;
    const ready = audio.processingStatus === 'ready' && audio.kind === 'rendition';
    const originalFallback =
      result.track.publishStatus === 'published' &&
      result.track.reviewStatus === 'approved' &&
      audio.kind === 'original' &&
      audio.format === 'mp3' &&
      /^incoming\/[a-f0-9-]+\/[a-f0-9-]+$/.test(audio.objectKey);
    if (!ready && !originalFallback) {
      return NextResponse.json(
        { error: { code: 'audio_not_ready', message: 'Audio is still processing.' } },
        { status: 409, headers: AUDIO_ERROR_HEADERS },
      );
    }
    try {
      // On the single-account Cloudflare Worker, stream from private R2
      // directly after the existing playback token and access checks.
      // Vercel keeps the existing signed-URL behavior unchanged.
      const nativeStream = await streamFromNativeR2(
        request,
        audio.objectKey,
        ready ? 'ODDIO_STREAMING' : 'ODDIO_ORIGINALS',
        contentTypeFor(audio.format),
      );
      if (nativeStream) return nativeStream;

      const response = NextResponse.redirect(
        ready ? presignR2Get(audio.objectKey) : presignR2OriginalGet(audio.objectKey),
        307,
      );
      response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('Referrer-Policy', 'no-referrer');
      return response;
    } catch {
      return NextResponse.json(
        {
          error: {
            code: 'storage_unavailable',
            message: 'Audio storage is unavailable.',
          },
        },
        { status: 503, headers: AUDIO_ERROR_HEADERS },
      );
    }
  }

  const db = readDb();
  const track = db.tracks.find((item) => item.id === id);
  if (!track?.audio) {
    return NextResponse.json(
      { error: { code: 'not_found', message: 'Audio not found.' } },
      { status: 404, headers: AUDIO_ERROR_HEADERS },
    );
  }
  if (!accessForTrack(db, track, viewer).allowed) {
    return NextResponse.json(
      { error: { code: 'playback_denied', message: 'Playback is not authorized.' } },
      { status: 403, headers: AUDIO_ERROR_HEADERS },
    );
  }

  const filePath = objectKeyToPath(track.audio.objectKey);
  if (!filePath || !fs.existsSync(filePath)) {
    return NextResponse.json(
      {
        error: {
          code: 'audio_missing',
          message:
            'Audio file is not available. Run npm run setup:demo to generate samples.',
        },
      },
      { status: 404, headers: AUDIO_ERROR_HEADERS },
    );
  }

  const stat = fs.statSync(filePath);
  const range = request.headers.get('range');
  const headers: Record<string, string> = {
    'Content-Type': contentTypeFor(track.audio.format),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=0, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  };

  if (range) {
    // RFC 9110 single byte ranges, including suffix requests from Safari and
    // other players. Reject multiple or malformed ranges rather than silently
    // serving a different slice.
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      return new NextResponse('Invalid range', {
        status: 416,
        headers: {
          'Content-Range': `bytes */${stat.size}`,
          'Cache-Control': 'private, no-store',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
    const start = match[1]
      ? Number.parseInt(match[1], 10)
      : Math.max(0, stat.size - Number.parseInt(match[2]!, 10));
    const end =
      match[1] && match[2]
        ? Math.min(Number.parseInt(match[2], 10), stat.size - 1)
        : stat.size - 1;
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start >= stat.size ||
      start > end
    ) {
      return new NextResponse('Range not satisfiable', {
        status: 416,
        headers: {
          'Content-Range': `bytes */${stat.size}`,
          'Cache-Control': 'private, no-store',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
    const length = end - start + 1;
    const buffer = Buffer.alloc(length);
    const fd = fs.openSync(filePath, 'r');
    try {
      fs.readSync(fd, buffer, 0, length, start);
    } finally {
      fs.closeSync(fd);
    }
    return new NextResponse(new Uint8Array(buffer), {
      status: 206,
      headers: {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': String(length),
      },
    });
  }

  const buffer = fs.readFileSync(filePath);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: { ...headers, 'Content-Length': String(stat.size) },
  });
}
