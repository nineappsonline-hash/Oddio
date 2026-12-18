import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { defaultLocale, isLocale } from '@/i18n/config';

const PUBLIC_FILE = /\.(.*)$/;
const SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Some OAuth providers may return to the localized homepage instead of
  // the configured callback. Exchange the authorization code server-side.
  if (
    (pathname === '/en' ||
      pathname === '/ar' ||
      pathname === '/en/' ||
      pathname === '/ar/') &&
    request.nextUrl.searchParams.has('code')
  ) {
    const callback = request.nextUrl.clone();
    callback.pathname = '/auth/callback';
    callback.searchParams.set('next', pathname.startsWith('/ar') ? '/ar' : '/en');
    return NextResponse.redirect(callback);
  }

  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/go/') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/auth') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    PUBLIC_FILE.test(pathname)
  ) {
    return NextResponse.next();
  }

  const segments = pathname.split('/').filter(Boolean);
  const first = segments[0];
  let response: NextResponse;
  if (first && isLocale(first)) {
    response = NextResponse.next({ request });
    response.cookies.set('aim_locale', first, { path: '/', maxAge: 60 * 60 * 24 * 365 });
  } else {
    const cookieLocale = request.cookies.get('aim_locale')?.value;
    const headerLocale = request.headers
      .get('accept-language')
      ?.toLowerCase()
      .startsWith('ar')
      ? 'ar'
      : null;
    const locale =
      (cookieLocale && isLocale(cookieLocale) ? cookieLocale : null) ??
      headerLocale ??
      defaultLocale;
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
    response = NextResponse.redirect(url);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Only contact Supabase when an auth cookie is present. New/anonymous
  // visitors should not pay for an auth check on every page view.
  const hasSession = request.cookies
    .getAll()
    .some(({ name }) => name.startsWith('sb-') && name.includes('-auth-token'));
  if (url && key && hasSession) {
    const supabase = createServerClient(url, key, {
      cookieOptions: {
        path: '/',
        sameSite: 'lax',
        secure: request.nextUrl.protocol === 'https:',
        maxAge: SESSION_COOKIE_MAX_AGE,
      },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          items: Array<{
            name: string;
            value: string;
            options?: Record<string, unknown>;
          }>,
        ) {
          // Keep the refreshed session visible to the downstream RSC in this
          // request, and persist it to the user's browser for the next visit.
          for (const { name, value, options } of items) {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          }
          if (response.headers.get('x-middleware-next') === '1') {
            const refreshed = NextResponse.next({ request });
            for (const cookie of response.cookies.getAll()) {
              refreshed.cookies.set(cookie);
            }
            response = refreshed;
          }
        },
      },
    });
    // Validates or refreshes expired access tokens via the refresh token.
    // A revoked or expired refresh token remains invalid; it isn't recreated.
    try {
      await supabase.auth.getUser();
    } catch {
      // Network failures should not prevent anonymous pages from loading.
    }
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
