import { getSessionUser } from '@/lib/auth/session';
import { assertSameOrigin, jsonError } from '@/lib/api-helpers';
import { AppError, Errors } from '@/lib/errors';
import { env, demoMode } from '@/lib/env';
import { getNativeOriginalBucket } from '@/lib/storage/r2-native-upload';
import { multipartPartCount, multipartPartLength } from '@/lib/storage/multipart-parts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Same-origin, authorized upload of one R2 multipart chunk, max 8 MiB. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    if (demoMode || process.env.R2_NATIVE_BINDINGS !== 'true')
      throw new AppError('storage_unavailable', 'Native uploads unavailable.', 503);
    const user = await getSessionUser();
    if (!user) throw Errors.unauthorized();
    if (!user.isArtistManager) throw Errors.forbidden();

    const params = new URL(request.url).searchParams;
    const key = params.get('key') ?? '';
    const uploadId = params.get('uploadId') ?? '';
    const partNumber = Number(params.get('partNumber'));
    const totalBytes = Number(params.get('bytes'));
    if (!new RegExp(`^incoming/${user.id}/[a-f0-9-]{36}$`).test(key))
      throw Errors.forbidden();
    if (
      !uploadId.startsWith('native:') ||
      uploadId.length > 512 ||
      !Number.isSafeInteger(totalBytes) ||
      totalBytes < 5 * 1024 * 1024 ||
      totalBytes > env.audioMaxUploadBytes ||
      !Number.isSafeInteger(partNumber) ||
      partNumber < 1 ||
      partNumber > multipartPartCount(totalBytes)
    ) {
      throw Errors.invalid('Invalid multipart upload session');
    }
    const length = Number(request.headers.get('content-length'));
    if (length !== multipartPartLength(totalBytes, partNumber) || !request.body)
      throw Errors.invalid('Multipart part length mismatch');
    // An ArrayBuffer has an exact length for the R2 binding, unlike a
    // generic request stream passed through the Next.js adapter.
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== length)
      throw Errors.invalid('Multipart part body length mismatch');

    const bucket = getNativeOriginalBucket();
    if (!bucket) throw new AppError('storage_unavailable', 'R2 unavailable.', 503);
    const multipart = bucket.resumeMultipartUpload(key, uploadId.slice(7));
    const part = await multipart.uploadPart(partNumber, bytes);
    return new Response(null, {
      status: 204,
      headers: { ETag: part.etag, 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return jsonError(error);
  }
}
