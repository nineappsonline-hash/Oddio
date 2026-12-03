import { getCloudflareContext } from '@opennextjs/cloudflare';
import { AppError } from '@/lib/errors';

export type NativeUploadPart = { partNumber: number; etag: string };
export type NativeMultipartUpload = {
  uploadId: string;
  uploadPart(partNumber: number, body: ReadableStream<Uint8Array> | ArrayBuffer): Promise<NativeUploadPart>;
  abort(): Promise<void>;
  complete(parts: NativeUploadPart[]): Promise<unknown>;
};
export type NativeOriginalObject = {
  size: number;
  body: ReadableStream<Uint8Array>;
};
export type NativeOriginalBucket = {
  head(key: string): Promise<{ size: number } | null>;
  get(key: string): Promise<NativeOriginalObject | null>;
  put(key: string, body: ReadableStream<Uint8Array>, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
  createMultipartUpload(key: string, options: { httpMetadata: { contentType: string } }): Promise<NativeMultipartUpload>;
  resumeMultipartUpload(key: string, uploadId: string): NativeMultipartUpload;
};

export function getNativeOriginalBucket(): NativeOriginalBucket | null {
  if (process.env.R2_NATIVE_BINDINGS !== 'true') return null;
  try {
    const bucket = getCloudflareContext().env.ODDIO_ORIGINALS as NativeOriginalBucket | undefined;
    if (bucket && typeof bucket.head === 'function' && typeof bucket.get === 'function') {
      return bucket;
    }
  } catch {
    // Non-Cloudflare deployments continue to use the existing S3 URL backend.
  }
  throw new AppError('storage_unavailable', 'R2 original bucket binding is unavailable.', 503);
}
