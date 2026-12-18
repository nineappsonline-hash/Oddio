// Fail-closed validation of database-provided deletion inventory.
// This module is pure: it never reads credentials, contacts storage, or deletes data.
import { z } from 'zod';

const uuid = z.string().uuid();
// Require ownership evidence to be complete. Missing "shared" must never be
// treated as "not shared", even in read-only preflight.
const audioAsset = z
  .object({
    id: uuid,
    kind: z.string().min(1),
    object_key: z.string().min(1),
    shared: z.boolean(),
  })
  .strict();

const episode = z
  .object({
    id: uuid,
    audio_object_key: z.string().nullable(),
    shared: z.boolean(),
  })
  .strict();

const inventorySchema = z
  .object({
    requestId: uuid,
    artistIds: z.array(uuid),
    trackIds: z.array(uuid),
    showIds: z.array(uuid),
    audioAssets: z.array(audioAsset),
    episodes: z.array(episode),
    artworkAssets: z.array(z.object({ id: uuid, objectKey: z.string().min(1) })),
    staffReviewCount: z.number().int().nonnegative(),
    staffRoleCount: z.number().int().nonnegative(),
  })
  .strict();

export type DeletionInventory = z.infer<typeof inventorySchema>;

export function parseDeletionInventory(
  value: unknown,
  requestId: string,
): DeletionInventory {
  const expected = uuid.parse(requestId);
  const inventory = inventorySchema.parse(value);
  if (inventory.requestId !== expected) throw new Error('Deletion inventory mismatch');
  return inventory;
}

export function classifyDeletion(inventory: DeletionInventory) {
  const blockers: string[] = [];
  if (inventory.staffReviewCount || inventory.staffRoleCount)
    blockers.push('staff-records');
  if (inventory.artistIds.length || inventory.trackIds.length || inventory.showIds.length)
    blockers.push('creator-content-ownership');
  if (
    inventory.audioAssets.some((a) => a.shared) ||
    inventory.episodes.some((a) => a.shared)
  )
    blockers.push('shared-media');
  if (inventory.artworkAssets.length) blockers.push('artwork-storage-ownership');
  if (inventory.audioAssets.length || inventory.episodes.some((a) => a.audio_object_key))
    blockers.push('media-cleanup-not-implemented');
  // Passing inventory checks does NOT authorize account or storage deletion.
  blockers.push('deletion-executor-not-approved');
  return { ready: false as const, blockers };
}
