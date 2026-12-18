import { getSessionUser } from '@/lib/auth/session';
import { jsonOk, jsonError } from '@/lib/api-helpers';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const user = await getSessionUser();
    const response = jsonOk(
      user ? { id: user.id, displayName: user.displayName, handle: user.handle } : null,
    );
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
