import crypto from 'node:crypto';
import { reviewDecisionInput } from '@ai-music/contracts';
import { mutateDb } from '@/lib/data/db';
import { loadDbFromSupabase, persistChanges } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { reviewTrack } from '@/lib/data/mutations';
import {
  presignR2Delete,
  presignR2OriginalGet,
  presignR2StreamingPut,
} from '@/lib/storage/r2-presign';
import { AppError } from '@/lib/errors';
import {
  getNativeOriginalBucket,
  getNativeStreamingBucket,
} from '@/lib/storage/r2-native-upload';
import {
  assertSameOrigin,
  jsonError,
  jsonOk,
  parseBody,
  requireRole,
} from '@/lib/api-helpers';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const user = await requireRole(['admin', 'super_admin']);
    const { id } = await context.params;
    const input = await parseBody(request, reviewDecisionInput);
    let track;
    if (demoMode) {
      track = mutateDb((db) => reviewTrack(db, user, id, input.decision, input.reason));
    } else {
      const before = await loadDbFromSupabase();
      const after = structuredClone(before);
      const candidate = after.tracks.find((item) => item.id === id);
      if (
        input.decision === 'approve' &&
        candidate?.audio?.processingStatus !== 'ready'
      ) {
        // MP3 originals can be served directly while the external transcoding
        // worker is unavailable. Copy into the private streaming bucket first.
        // Never label the untranscoded original as a 320 kbps rendition.
        const original = candidate?.audio;
        if (
          !original ||
          original.format !== 'mp3' ||
          !original.objectKey ||
          !/^incoming[/][a-f0-9-]+[/][a-f0-9-]+$/.test(original.objectKey) ||
          ((!original.sha256 || !/^[a-f0-9]{64}$/.test(original.sha256)) &&
            original.bytes !== 1)
        ) {
          throw new AppError(
            'audio_not_ready',
            'Audio processing has not finished. Only verified MP3 originals can be approved until the media worker is available.',
            409,
          );
        }
        const nativeOriginals = getNativeOriginalBucket();
        const nativeStreaming = getNativeStreamingBucket();
        let objectKey: string;
        if (nativeOriginals && nativeStreaming) {
          // The Cloudflare Worker already has private R2 bindings. Approval
          // must not depend on S3 API credentials from the old hosting setup.
          const metadata = await nativeOriginals.head(original.objectKey);
          if (
            !metadata ||
            !Number.isSafeInteger(metadata.size) ||
            metadata.size < 1024 ||
            metadata.size > 100 * 1024 * 1024
          ) {
            throw new AppError(
              'audio_unavailable',
              'Original MP3 is unavailable or invalid.',
              503,
            );
          }
          if (original.bytes !== 1 && original.bytes !== metadata.size) {
            throw new AppError(
              'audio_invalid',
              'Original audio size could not be verified.',
              422,
            );
          }
          // Legacy uploads recorded a one-byte placeholder. Hash the real
          // object without loading the entire MP3 into Worker memory.
          if (original.bytes === 1) {
            if (metadata.size > 25 * 1024 * 1024) {
              throw new AppError(
                'audio_invalid',
                'Original exceeds the 25 MB legacy repair limit.',
                422,
              );
            }
            const source = await nativeOriginals.get(original.objectKey);
            if (!source?.body || source.size !== metadata.size) {
              throw new AppError(
                'audio_unavailable',
                'Original MP3 is unavailable for repair.',
                503,
              );
            }
            const digest = crypto.createHash('sha256');
            const reader = source.body.getReader();
            let total = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              total += value.byteLength;
              if (total > metadata.size) {
                await reader.cancel();
                throw new AppError('audio_invalid', 'Original audio size mismatch.', 422);
              }
              digest.update(value);
            }
            if (total !== metadata.size) {
              throw new AppError(
                'audio_invalid',
                'Original MP3 failed size verification.',
                422,
              );
            }
            original.bytes = total;
            original.sha256 = digest.digest('hex');
          }
          if (!original.sha256 || !/^[a-f0-9]{64}$/.test(original.sha256)) {
            throw new AppError('audio_not_ready', 'Original checksum is missing.', 409);
          }
          objectKey = `${candidate.id}/${original.sha256}-original.mp3`;
          // R2-backed streams retain length metadata and do not require
          // presigned HTTPS requests or public bucket access.
          const source = await nativeOriginals.get(original.objectKey);
          if (!source?.body || source.size !== original.bytes) {
            throw new AppError(
              'audio_unavailable',
              'Original audio could not be read.',
              503,
            );
          }
          await nativeStreaming.put(objectKey, source.body, {
            httpMetadata: { contentType: 'audio/mpeg' },
          });
        } else {
          // Legacy non-Cloudflare hosts continue to use signed R2 URLs.
          if (!Number.isSafeInteger(original.bytes) || original.bytes < 1024) {
            const verify = await fetch(presignR2OriginalGet(original.objectKey), {
              cache: 'no-store',
              signal: AbortSignal.timeout(30000),
            });
            if (!verify.ok || !verify.body)
              throw new AppError(
                'audio_unavailable',
                'Original MP3 is unavailable for automatic repair.',
                503,
              );
            const digest = crypto.createHash('sha256');
            let total = 0;
            const reader = verify.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              total += value.byteLength;
              if (total > 25 * 1024 * 1024) {
                await reader.cancel();
                throw new AppError(
                  'audio_invalid',
                  'Original exceeds the 25 MB limit.',
                  422,
                );
              }
              digest.update(value);
            }
            if (total < 1024)
              throw new AppError(
                'audio_invalid',
                'Original MP3 failed checksum verification.',
                422,
              );
            original.bytes = total;
            original.sha256 = digest.digest('hex');
          }
          const source = await fetch(presignR2OriginalGet(original.objectKey), {
            cache: 'no-store',
            signal: AbortSignal.timeout(12000),
          });
          if (!source.ok || !source.body)
            throw new AppError(
              'audio_unavailable',
              'Original audio could not be fetched from storage.',
              503,
            );
          const bytes = Number(source.headers.get('content-length'));
          if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes !== original.bytes) {
            await source.body.cancel();
            throw new AppError(
              'audio_invalid',
              'Original audio size could not be verified.',
              422,
            );
          }
          objectKey = `${candidate.id}/${original.sha256}-original.mp3`;
          const upload = await fetch(presignR2StreamingPut(objectKey), {
            method: 'PUT',
            body: source.body,
            duplex: 'half',
            headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(bytes) },
            signal: AbortSignal.timeout(20000),
          } as RequestInit & { duplex: 'half' });
          if (!upload.ok)
            throw new AppError(
              'audio_copy_failed',
              'Could not prepare the MP3 for streaming.',
              503,
            );
        }
        candidate.audio = {
          ...original,
          kind: 'rendition',
          objectKey,
          processingStatus: 'ready',
          // Unknown bitrate is not a claim of high quality.
          bitrateKbps: original.bitrateKbps,
        };
        candidate.qualityLabel = 'standard';
      }
      track = reviewTrack(after, user, id, input.decision, input.reason);
      await persistChanges(before, after);
      if (input.decision === 'reject' && candidate?.audio?.objectKey) {
        // Rejection is persisted first. Never remove an object still referenced by another track.
        const key = candidate.audio.objectKey;
        const referencedElsewhere = after.tracks.some(
          (item) => item.id !== id && item.audio?.objectKey === key,
        );
        if (!referencedElsewhere) {
          const bucket = key.startsWith('incoming/')
            ? 'ai-music-originals'
            : 'ai-music-streaming';
          try {
            const native = key.startsWith('incoming/')
              ? getNativeOriginalBucket()
              : getNativeStreamingBucket();
            if (native) {
              await native.delete(key);
            } else {
              const response = await fetch(presignR2Delete(bucket, key, id), {
                method: 'DELETE',
                signal: AbortSignal.timeout(12000),
              });
              if (!response.ok && response.status !== 404) {
                console.error('Rejected track storage cleanup failed', {
                  trackId: id,
                  status: response.status,
                });
              }
            }
          } catch (error) {
            console.error('Rejected track storage cleanup failed', {
              trackId: id,
              error,
            });
          }
        }
      }
    }
    return jsonOk({ track });
  } catch (error) {
    return jsonError(error);
  }
}
