import { demoMode } from '@/lib/env';
import { serviceClient } from '@/lib/data/supabase-store';
import { Errors } from '@/lib/errors';
import { assertSameOrigin, jsonError, jsonOk, requireUser } from '@/lib/api-helpers';
import { safeDeletionStatus } from '@/lib/auth/deletion-request-status';

export const runtime = 'nodejs';

// Release gate is deliberately code-owned and cannot be bypassed by toggling
// environment variables. Enable only in a reviewed change that includes a
// production executor, media clean-up and full retention/ownership audit.
const ACCOUNT_DELETION_RELEASE_READY = false as const;

export async function GET() {
  try {
    const viewer = await requireUser();
    if (demoMode) return jsonOk({ enabled: false, status: null });
    const { data, error } = await serviceClient()
      .from('account_deletion_requests')
      .select('status')
      .eq('user_id', viewer.id)
      .maybeSingle();
    if (error) throw Errors.server('Could not load deletion status');
    return jsonOk({ enabled: false, status: safeDeletionStatus(data?.status) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireUser();
    // Don't accept, enqueue or imply completion of requests until the
    // production deletion path is implemented and approved.
    if (!ACCOUNT_DELETION_RELEASE_READY) {
      throw Errors.invalid('Account deletion is not available in this build.');
    }
    // This branch intentionally does not ship a production deletion executor.
    throw Errors.invalid('Account deletion is not available in this build.');
  } catch (error) {
    return jsonError(error);
  }
}
