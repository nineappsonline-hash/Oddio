import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { R2_MULTIPART_THRESHOLD } from '@/lib/storage/multipart-parts';

export const dynamic = 'force-dynamic';

/** Public, non-sensitive upload policy for pre-upload client validation. */
export async function GET() {
  return NextResponse.json(
    {
      maxUploadBytes: env.audioMaxUploadBytes,
      multipartThresholdBytes: R2_MULTIPART_THRESHOLD,
      format: 'mp3',
    },
    {
      headers: { 'Cache-Control': 'private, no-store' },
    },
  );
}
