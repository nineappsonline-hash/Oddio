import { getSessionUser } from '@/lib/auth/session';
import { assertSameOrigin, jsonError } from '@/lib/api-helpers';
import { AppError, Errors } from '@/lib/errors';
import { env, demoMode } from '@/lib/env';
import { getNativeOriginalBucket } from '@/lib/storage/r2-native-upload';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Authenticated same-origin upload to the private Cloudflare R2 binding.
 * Used only on the single-account Worker; Vercel still issues S3 presigned PUTs.
 * No client-controlled bucket names, storage credentials or public R2 access.
 */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    if (demoMode || process.env.R2_NATIVE_BINDINGS !== 'true')
      throw new AppError(
        'storage_unavailable',
        'Native R2 uploads are unavailable.',
        503,
      );
    const user = await getSessionUser();
    if (!user) throw Errors.unauthorized();
    if (!user.isArtistManager) throw Errors.forbidden();

    const key = new URL(request.url).searchParams.get('key') ?? '';
    if (!new RegExp(`^incoming/${user.id}/[a-f0-9-]{36}$`).test(key))
      throw Errors.forbidden();

    const type = request.headers.get('content-type') ?? '';
    if (!['audio/mpeg', 'audio/mp3'].includes(type))
      throw Errors.invalid('Unsupported audio type');
    const declared = Number(request.headers.get('content-length'));
    if (
      !Number.isSafeInteger(declared) ||
      declared < 1 ||
      declared > env.audioMaxUploadBytes
    )
      throw Errors.invalid('Invalid audio size');
    if (!request.body) throw Errors.invalid('Missing audio body');
    // R2 binding uploads require a known-length body. Next/OpenNext may
    // expose the incoming request as a generic stream with unknown length.
    // This route is only for files smaller than the 8-MiB multipart threshold.
    if (declared >= 8 * 1024 * 1024)
      throw Errors.invalid('Use multipart upload for files of 8 MiB or more');
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== declared)
      throw Errors.invalid('Audio upload length does not match Content-Length');

    const bucket = getNativeOriginalBucket();
    if (!bucket) throw new AppError('storage_unavailable', 'Storage unavailable.', 503);
    // Upload grants are random UUIDs; never overwrite an existing object.
    if (await bucket.head(key))
      throw new AppError('upload_exists', 'Upload already exists.', 409);
    await bucket.put(key, bytes, { httpMetadata: { contentType: type } });
    const stored = await bucket.head(key);
    if (!stored || stored.size !== declared)
      throw new AppError('upload_size_mismatch', 'Uploaded audio length mismatch.', 422);
    return new Response(null, {
      status: 204,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return jsonError(error);
  }
}
