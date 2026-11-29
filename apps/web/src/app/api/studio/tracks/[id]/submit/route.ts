import { mutateDb } from '@/lib/data/db';
import { demoMode } from '@/lib/env';
import { loadDbFromSupabase, persistChanges } from '@/lib/data/supabase-store';
import { submitTrackForReview } from '@/lib/data/mutations';
import { assertSameOrigin, jsonError, jsonOk, requireUser } from '@/lib/api-helpers';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { id } = await context.params;
    let track;
    if (demoMode) {
      track = mutateDb((db) => submitTrackForReview(db, user, id));
    } else {
      const before = await loadDbFromSupabase();
      const after = structuredClone(before);
      track = submitTrackForReview(after, user, id);
      await persistChanges(before, after);
    }
    return jsonOk({ track });
  } catch (error) {
    return jsonError(error);
  }
}
