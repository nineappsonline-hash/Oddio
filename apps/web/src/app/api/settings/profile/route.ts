import { z } from 'zod';
import { locales } from '@ai-music/contracts';
import { mutateDb } from '@/lib/data/db';
import { demoMode } from '@/lib/env';
import { getSupabaseServer } from '@/lib/supabase/server';
import { Errors } from '@/lib/errors';
import { updateProfile } from '@/lib/data/mutations';
import { assertSameOrigin, jsonError, jsonOk, parseBody } from '@/lib/api-helpers';
import { requireUser } from '@/lib/api-helpers';

export const runtime = 'nodejs';

const schema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  locale: z.enum(locales).optional(),
  country: z.string().trim().max(2).optional(),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = await parseBody(request, schema);
    if (demoMode) {
      mutateDb((db) => updateProfile(db, user, input));
    } else {
      const client = await getSupabaseServer();
      if (!client) throw Errors.unauthorized();
      const patch = {
        ...(input.displayName !== undefined ? { display_name: input.displayName } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.country !== undefined ? { country: input.country.toUpperCase() } : {}),
      };
      if (Object.keys(patch).length) {
        const { data, error } = await client
          .from('profiles')
          .update(patch)
          .eq('id', user.id)
          .select('id')
          .maybeSingle();
        if (error) throw new Error('Profile update failed: ' + error.message);
        if (!data) throw Errors.notFound('User not found');
      }
    }
    return jsonOk({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
