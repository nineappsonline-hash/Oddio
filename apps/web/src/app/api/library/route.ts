import { requireUser, jsonOk, jsonError } from '@/lib/api-helpers';
import { readRuntimeDb } from '@/lib/data/runtime-store';
import { getLibraryData, getHistoryData } from '@/lib/data/queries';
import { filterMusicDb, getContentLanguagePreference } from '@/lib/content-language';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const user = await requireUser();
    const viewer = { userId: user.id, roles: user.roles };
    const db = filterMusicDb(await readRuntimeDb(), await getContentLanguagePreference());
    const library = getLibraryData(db, viewer);
    const response = jsonOk({
      ...library,
      history: getHistoryData(db, viewer).slice(0, 50),
    });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
