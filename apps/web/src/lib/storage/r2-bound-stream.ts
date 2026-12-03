import { getCloudflareContext } from '@opennextjs/cloudflare';

type R2ObjectHead = { size: number; httpEtag?: string };
type R2ObjectBody = R2ObjectHead & { body: ReadableStream<Uint8Array> };
type BoundBucket = {
  head(key: string): Promise<R2ObjectHead | null>;
  get(key: string, options?: { range: { offset: number; length: number } }): Promise<R2ObjectBody | null>;
};

type BoundBucketName = 'ODDIO_ORIGINALS' | 'ODDIO_STREAMING';

const PRIVATE_HEADERS = {
  'Accept-Ranges': 'bytes',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function error(status: number, message: string, size?: number): Response {
  return new Response(message, {
    status,
    headers: {
      ...PRIVATE_HEADERS,
      ...(status === 416 && size !== undefined ? { 'Content-Range': `bytes */${size}` } : {}),
    },
  });
}

/**
 * Serve private R2 audio only *after* the calling API route has checked user
 * permissions, release status and playback token. No public bucket exposure.
 * Returns null on Vercel, which keeps using existing S3 signed URLs.
 */
export async function streamFromNativeR2(
  request: Request,
  objectKey: string,
  bucketName: BoundBucketName,
  contentType = 'audio/mpeg',
): Promise<Response | null> {
  if (process.env.R2_NATIVE_BINDINGS !== 'true') return null;

  // Prevent path traversal even when a database row or URL is malformed.
  if (!objectKey || objectKey.includes('..') || objectKey.startsWith('/') ||
      !/^[a-zA-Z0-9/_-]+(?:\.[a-zA-Z0-9]+)?$/.test(objectKey)) {
    return error(404, 'Audio not found.');
  }

  try {
    const env = getCloudflareContext().env;
    const bucket = env[bucketName] as BoundBucket | undefined;
    if (!bucket || typeof bucket.get !== 'function') {
      return error(503, 'Audio storage is unavailable.');
    }

    const metadata = await bucket.head(objectKey);
    if (!metadata) return error(404, 'Audio not found.');
    if (!Number.isSafeInteger(metadata.size) || metadata.size <= 0) {
      return error(503, 'Invalid audio metadata.');
    }

    const rawRange = request.headers.get('range');
    let range: { offset: number; length: number } | undefined;
    if (rawRange) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rawRange);
      if (!match || (!match[1] && !match[2])) return error(416, 'Invalid range.', metadata.size);

      const start = match[1]
        ? Number(match[1])
        : Math.max(0, metadata.size - Number(match[2]));
      const end = match[1] && match[2]
        ? Math.min(Number(match[2]), metadata.size - 1)
        : metadata.size - 1;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
          start < 0 || start >= metadata.size || end < start) {
        return error(416, 'Range not satisfiable.', metadata.size);
      }
      range = { offset: start, length: end - start + 1 };
    }

    const object = await bucket.get(objectKey, range ? { range } : undefined);
    if (!object) return error(404, 'Audio not found.');

    const headers = new Headers(PRIVATE_HEADERS);
    headers.set('Content-Type', contentType);
    headers.set('Content-Length', String(range?.length ?? metadata.size));
    if (metadata.httpEtag) headers.set('ETag', metadata.httpEtag);
    if (range) {
      headers.set('Content-Range',
        `bytes ${range.offset}-${range.offset + range.length - 1}/${metadata.size}`);
    }
    return new Response(object.body, { status: range ? 206 : 200, headers });
  } catch {
    return error(503, 'Audio storage is unavailable.');
  }
}
