import { serviceClient } from '@/lib/data/supabase-store';

type Asset = { shared?: boolean; object_key?: string; audio_object_key?: string | null };
export type DeletionInventory = {
  requestId: string;
  artistIds: string[];
  trackIds: string[];
  showIds: string[];
  audioAssets: Asset[];
  episodes: Asset[];
  artworkAssets: Array<{ id: string; objectKey: string }>;
  staffReviewCount: number;
  staffRoleCount: number;
};

export function classifyDeletion(inventory: DeletionInventory) {
  const blockers: string[] = [];
  if (inventory.staffReviewCount || inventory.staffRoleCount) blockers.push('staff-records');
  if (inventory.artistIds.length || inventory.trackIds.length || inventory.showIds.length)
    blockers.push('creator-content-ownership');
  if (inventory.audioAssets.some(a => a.shared) || inventory.episodes.some(a => a.shared))
    blockers.push('shared-media');
  if (inventory.artworkAssets.length) blockers.push('artwork-storage-ownership');
  if (inventory.audioAssets.length || inventory.episodes.some(a => a.audio_object_key))
    blockers.push('media-cleanup-not-implemented');
  // Even listener-only accounts still require a complete FK and retention audit.
  blockers.push('deletion-executor-not-approved');
  return { ready: false as const, blockers };
}

export async function inspectDeletionRequest(requestId: string) {
  const { data, error } = await serviceClient().rpc('account_deletion_inventory', { p_request_id: requestId });
  if (error || !data) throw new Error('Deletion inventory unavailable');
  const inventory = data as DeletionInventory;
  if (inventory.requestId !== requestId) throw new Error('Deletion inventory mismatch');
  return { requestId, ...classifyDeletion(inventory) };
}
