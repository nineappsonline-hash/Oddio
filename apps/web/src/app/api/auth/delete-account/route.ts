import { z } from 'zod';
import { demoMode } from '@/lib/env';
import { getSupabaseServer } from '@/lib/supabase/server';
import { serviceClient } from '@/lib/data/supabase-store';
import { Errors } from '@/lib/errors';
import { assertSameOrigin, jsonError, jsonOk, parseBody, rateLimit, requireUser } from '@/lib/api-helpers';
import { safeDeletionStatus } from '@/lib/auth/deletion-request-status';

export const runtime = 'nodejs';
const schema = z.object({ password: z.string().min(1).max(200), confirm: z.literal(true) }).strict();

export async function GET() {
  try {
    const viewer = await requireUser();
    // The executor, retention audit and media cleanup are not approved. Do not
    // expose a destructive action based on a deploy-time flag alone.
    if (demoMode) return jsonOk({ enabled: false, status: null });
    const { data, error } = await serviceClient()
      .from('account_deletion_requests')
      .select('status')
      .eq('user_id', viewer.id)
      .maybeSingle();
    if (error) throw Errors.server('Could not load deletion status');
    return jsonOk({ enabled: false, status: safeDeletionStatus(data?.status) });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const viewer = await requireUser();
    rateLimit('account-deletion:'+viewer.id, 3, 60_000);
    // Do not accept requests until the durable deletion worker is operational.
    if (demoMode || process.env.ACCOUNT_DELETION_ENABLED !== 'true' || process.env.ACCOUNT_DELETION_EXECUTOR_APPROVED !== 'true')
      throw Errors.invalid('Account deletion is not available in this build.');
    const input = await parseBody(request, schema);
    const client = await getSupabaseServer();
    if (!client) throw Errors.server('Authentication unavailable');
    const { data: current, error: identityError } = await client.auth.getUser();
    if (identityError || current.user?.id !== viewer.id || !current.user.email)
      throw Errors.unauthorized();
    const { data: verified, error } = await client.auth.signInWithPassword({
      email: current.user.email, password: input.password,
    });
    if (error || verified.user?.id !== viewer.id) throw Errors.invalid('Reauthentication failed.');
    const { error: writeError } = await serviceClient().from('account_deletion_requests')
      .upsert({user_id: viewer.id}, {onConflict:'user_id', ignoreDuplicates:true});
    if (writeError) throw Errors.server('Could not request deletion');
    return jsonOk({requested:true});
  } catch (error) { return jsonError(error); }
}
