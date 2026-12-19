import { getPodcastCatalog } from '@/lib/podcasts/catalog';
import {
  filterPodcastCatalog,
  getContentLanguagePreference,
} from '@/lib/content-language';
import { jsonOk, jsonError } from '@/lib/api-helpers';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const response = jsonOk(
      filterPodcastCatalog(
        await getPodcastCatalog(),
        await getContentLanguagePreference(),
      ),
    );
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
