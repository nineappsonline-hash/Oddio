import { getCloudflareContext } from '@opennextjs/cloudflare';
import { AppError } from '@/lib/errors';

export type NativeUploadPart = { partNumber: number; etag: string };
export type NativeMultipartUpload = {
  uploadId: string;
  uploadPart(
    partNumber: number,
    body: ReadableStream<Uint8Array> | ArrayBuffer,
  ): Promise<NativeUploadPart>;
  abort(): Promise<void>;
  complete(parts: NativeUploadPart[]): Promise<unknown>;
};
export type NativeOriginalObject = {
  size: number;
  body: ReadableStream<Uint8Array>;
  httpMetadata?: { contentType?: string };
};
export type NativeOriginalBucket = {
  head(key: string): Promise<{ size: number } | null>;
  get(key: string): Promise<NativeOriginalObject | null>;
  delete(key: string): Promise<void>;
  put(
    key: string,
    body: ReadableStream<Uint8Array> | ArrayBuffer,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  createMultipartUpload(
    key: string,
    options: { httpMetadata: { contentType: string } },
  ): Promise<NativeMultipartUpload>;
  resumeMultipartUpload(key: string, uploadId: string): NativeMultipartUpload;
};

export function getNativeOriginalBucket(): NativeOriginalBucket | null {
  if (process.env.R2_NATIVE_BINDINGS !== 'true') return null;
  try {
    const bucket = (
      getCloudflareContext().env as CloudflareEnv & {
        ODDIO_ORIGINALS?: NativeOriginalBucket;
      }
    ).ODDIO_ORIGINALS;
    if (bucket && typeof bucket.head === 'function' && typeof bucket.get === 'function') {
      return bucket;
    }
  } catch {
    // Non-Cloudflare deployments continue to use the existing S3 URL backend.
  }
  throw new AppError(
    'storage_unavailable',
    'R2 original bucket binding is unavailable.',
    503,
  );
}

export type NativeStreamingBucket = {
  delete(key: string): Promise<void>;
  head(
    key: string,
  ): Promise<{ size: number; httpMetadata?: { contentType?: string } } | null>;
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<NativeOriginalObject | null>;
  put(
    key: string,
    body: ReadableStream<Uint8Array>,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
};

/** Private rendition writes never require S3 keys in the new Cloudflare account. */
export function getNativeStreamingBucket(): NativeStreamingBucket | null {
  if (process.env.R2_NATIVE_BINDINGS !== 'true') return null;
  try {
    const bucket = (
      getCloudflareContext().env as CloudflareEnv & {
        ODDIO_STREAMING?: NativeStreamingBucket;
      }
    ).ODDIO_STREAMING;
    if (bucket && typeof bucket.put === 'function') return bucket;
  } catch {
    // Legacy hosts keep their existing signed S3 upload behavior.
  }
  throw new AppError(
    'storage_unavailable',
    'R2 streaming bucket binding is unavailable.',
    503,
  );
}
