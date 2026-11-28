import { NextRequest, NextResponse } from 'next/server';
import { decodeShortShareCode } from '@/lib/short-share-link';
import { defaultLocale, isLocale } from '@/i18n/config';

export const dynamic = 'force-dynamic';

/** HTTP redirect for social crawlers, WhatsApp and Instagram link stickers.
 * An actual 307 Location header is required; RSC page redirects can respond
 * with HTTP 200 and a client-side redirect instruction instead.
 */
export function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  return context.params.then(({ code }) => {
    const target = decodeShortShareCode(code);
    if (!target) return new Response('Invalid Oddio share link', { status: 404 });
    const cookieLocale = request.cookies.get('aim_locale')?.value;
    const languageHeader = request.headers.get('accept-language') ?? '';
    const locale =
      cookieLocale && isLocale(cookieLocale)
        ? cookieLocale
        : languageHeader.toLowerCase().startsWith('ar')
          ? 'ar'
          : defaultLocale;
    const path =
      target.kind === 'track'
        ? `/${locale}/tracks/${target.id}`
        : `/${locale}/podcasts/episodes/${target.id}`;
    const destination = new URL(path, 'https://oddio.online');
    const response = NextResponse.redirect(destination, 307);
    response.headers.set('Cache-Control', 'public, max-age=300');
    return response;
  });
}
