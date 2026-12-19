import { serviceClient } from '@/lib/data/supabase-store';
import {
  classifyDeletion,
  parseDeletionInventory,
} from './deletion-inventory-policy.mts';

export async function inspectDeletionRequest(requestId: string) {
  const { data, error } = await serviceClient().rpc('account_deletion_inventory', {
    p_request_id: requestId,
  });
  if (error || !data) throw new Error('Deletion inventory unavailable');
  const inventory = parseDeletionInventory(data, requestId);
  return { requestId, ...classifyDeletion(inventory) };
}
