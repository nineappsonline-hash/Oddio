'use client';

import { apiRequest } from '@/lib/client-api';
import { uploadAudioWithProgress } from '@/lib/upload-audio-progress';

const DRAFT_KEY = 'oddio-multipart-v1';
export const MULTIPART_THRESHOLD = 8 * 1024 * 1024;
const MAX_SESSION_AGE_MS = 6 * 24 * 60 * 60 * 1000;

type MultipartDraft = {
  filename: string;
  size: number;
  lastModified: number;
  fingerprint: string | null;
  objectKey: string;
  uploadId: string;
  partSize: number;
  createdAt: number;
  completed?: boolean;
};

type MultipartAction = {
  action: 'start' | 'list' | 'part' | 'complete';
  filename?: string;
  contentType?: 'audio/mpeg';
  objectKey?: string;
  uploadId?: string;
  bytes: number;
  partNumber?: number;
  parts?: Array<{ partNumber: number; etag: string }>;
};

async function fingerprintFile(file: File): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    await file.arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

function sessionFor(file: File, fingerprint: string | null): MultipartDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as MultipartDraft;
    if (
      value.filename !== file.name ||
      value.size !== file.size ||
      value.lastModified !== file.lastModified ||
      !fingerprint ||
      value.fingerprint !== fingerprint ||
      value.createdAt > Date.now() ||
      Date.now() - value.createdAt > MAX_SESSION_AGE_MS ||
      value.partSize !== 8 * 1024 * 1024 ||
      !/^incoming\/[a-f0-9-]+\/[a-f0-9-]+$/.test(value.objectKey) ||
      typeof value.uploadId !== 'string' ||
      value.uploadId.length > 512
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
function saveSession(draft: MultipartDraft | null) {
  try {
    if (draft) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Browser storage is optional. The current upload will still work.
  }
}
/** Clear only after finalize persisted the new track in Supabase. */
export function clearCompletedMultipartDraft(objectKey: string) {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    const value = JSON.parse(raw) as MultipartDraft;
    if (value.objectKey === objectKey && value.completed) saveSession(null);
  } catch {
    /* browser storage is optional */
  }
}

async function action<T>(payload: MultipartAction): Promise<T> {
  return apiRequest<T>('/api/studio/uploads/multipart', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface MultipartProgress {
  progress: (percent: number) => void;
  onRequest: (xhr: XMLHttpRequest | null) => void;
}

/** Sequential 8-MiB parts; sessions survive reloads and failed PUTs, but a
 * user must reselect the exact same local file to resume. All uploaded parts
 * are reverified through R2 ListParts rather than trusting local storage.
 */
export async function uploadAudioMultipart(
  file: File,
  options: MultipartProgress,
): Promise<{ objectKey: string }> {
  const fingerprint = await fingerprintFile(file);
  let draft = sessionFor(file, fingerprint);
  if (!draft) {
    const started = await action<{
      objectKey: string;
      uploadId: string;
      partSize: number;
      bytes: number;
      native?: boolean;
    }>({
      action: 'start',
      filename: file.name,
      contentType: 'audio/mpeg',
      bytes: file.size,
    });
    draft = {
      filename: file.name,
      size: file.size,
      lastModified: file.lastModified,
      fingerprint,
      createdAt: Date.now(),
      objectKey: started.objectKey,
      uploadId: started.uploadId,
      partSize: started.partSize,
    };
    saveSession(draft);
  }

  if (draft.completed) {
    options.progress(100);
    return { objectKey: draft.objectKey };
  }
  const base = { objectKey: draft.objectKey, uploadId: draft.uploadId, bytes: file.size };
  const totalParts = Math.ceil(file.size / draft.partSize);
  const { parts } = await action<{
    parts: Array<{ partNumber: number; size: number; etag: string }>;
  }>({
    action: 'list',
    ...base,
  });
  // Native R2 binding does not implement ListParts. On resume we safely
  // re-upload each part, then complete with the newly returned ETags.
  const native = parts.length === 0 && !!draft.uploadId.startsWith('native:');
  const done = new Map(parts.map((part) => [part.partNumber, part.size]));
  const uploadedParts: Array<{ partNumber: number; etag: string }> = [];
  for (let partNumber = 1; partNumber <= totalParts; partNumber += 1) {
    const start = (partNumber - 1) * draft.partSize;
    const end = Math.min(file.size, start + draft.partSize);
    if (!native && done.get(partNumber) === end - start) {
      options.progress(Math.min(99, Math.floor((end / file.size) * 100)));
      continue;
    }
    const { uploadUrl } = await action<{ uploadUrl: string }>({
      action: 'part',
      ...base,
      partNumber,
    });
    // Signed URL stays browser-bound; R2 receives the bytes directly.
    const etag = await uploadAudioWithProgress(
      uploadUrl,
      file.slice(start, end),
      {},
      (percent) =>
        options.progress(
          Math.min(
            99,
            Math.floor(((start + ((end - start) * percent) / 100) / file.size) * 100),
          ),
        ),
      options.onRequest,
    );
    if (native) {
      if (!etag) throw new Error('R2 did not return a multipart ETag');
      uploadedParts.push({ partNumber, etag });
    }
  }
  // R2 is authoritative for part ETAGs and byte lengths.
  await action({
    action: 'complete',
    ...base,
    ...(native ? { parts: uploadedParts } : {}),
  });
  saveSession({ ...draft, completed: true });
  options.progress(100);
  return { objectKey: draft.objectKey };
}
