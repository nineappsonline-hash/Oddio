'use client';

import { useEffect, useState } from 'react';
import type { SessionUser } from '@ai-music/contracts';
import { SessionProvider } from '@/components/providers/SessionProvider';
import { ToastProvider } from '@/components/providers/ToastProvider';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import { ClientPerformance } from '@/components/providers/ClientPerformance';
import { PlayerBar } from '@/components/player/PlayerBar';
import { DeferredFullPlayer } from '@/components/player/DeferredFullPlayer';
import { DesktopTopBar } from '@/components/layout/DesktopTopBar';
import { DesktopChrome } from '@/components/layout/DesktopChrome';
import {
  MagicPathHomeSidebar,
  OddioMobileDock,
  MagicPathHomeHeader,
  MagicPathHomeListeningRail,
  MagicPathHomeBottomPlayer,
} from '@/components/layout/MagicPathHomeChrome';
import '@/components/layout/magicpath-home-shell.css';
import { MobileHeader, MobileNav } from '@/components/layout/MobileNav';
import { Footer } from '@/components/layout/Footer';
import { useLocalePath } from '@/lib/use-locale-path';
import { AmbientBackground } from '@/components/visuals/AmbientBackground';
import { AccountSidebar, AccountHeader } from '@/components/settings/AccountChrome';
import type { Locale } from '@ai-music/contracts';
import type { ContentLanguagePreference } from '@/lib/content-language';

type FavoriteGenresView =
  typeof import('@/components/onboarding/FavoriteGenresSelector').FavoriteGenresSelector;

function DeferredFavoriteGenres({
  userId,
  locale,
  pathname,
}: {
  userId: string;
  locale: Locale;
  pathname: string;
}) {
  const [View, setView] = useState<FavoriteGenresView | null>(null);

  useEffect(() => {
    if (View) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      void import('@/components/onboarding/FavoriteGenresSelector')
        .then(({ FavoriteGenresSelector }) => {
          if (!cancelled) setView(() => FavoriteGenresSelector);
        })
        .catch(() => {
          // An optional prompt must never take down the shell if Safari
          // cancels its chunk during navigation or the connection drops.
          if (!cancelled && attempt === 0) retry = setTimeout(() => load(1), 400);
        });
    };
    load(0);
    return () => {
      cancelled = true;
      if (retry !== undefined) clearTimeout(retry);
    };
  }, [View, pathname]);

  return View ? <View mode="welcome" locale={locale} userId={userId} /> : null;
}

export function AppShell({
  locale,
  user,
  children,
  contentLanguage,
}: {
  locale: Locale;
  contentLanguage: ContentLanguagePreference;
  user: SessionUser | null;
  children: React.ReactNode;
}) {
  const { pathname } = useLocalePath();
  const musicBrowseRoutes = new Set([
    `/${locale}`,
    `/${locale}/`,
    `/${locale}/discover`,
    `/${locale}/search`,
    `/${locale}/genres`,
    `/${locale}/artists`,
  ]);
  const detailPrefixes = [
    `/${locale}/tracks/`,
    `/${locale}/albums/`,
    `/${locale}/artists/`,
    `/${locale}/genres/`,
    `/${locale}/moods/`,
    `/${locale}/playlists/`,
    `/${locale}/library/`,
  ];
  const podcastMode =
    pathname === `/${locale}/podcasts` || pathname.startsWith(`/${locale}/podcasts/`);
  const accountMode = pathname === `/${locale}/settings`;
  const adminMode =
    pathname === `/${locale}/admin` || pathname.startsWith(`/${locale}/admin/`);
  const studioMode =
    pathname === `/${locale}/studio` || pathname.startsWith(`/${locale}/studio/`);
  const useMagicPathShell =
    accountMode ||
    adminMode ||
    studioMode ||
    podcastMode ||
    musicBrowseRoutes.has(pathname) ||
    pathname === `/${locale}/library` ||
    pathname === `/${locale}/charts` ||
    pathname === `/${locale}/soundspace` ||
    detailPrefixes.some((prefix) => pathname.startsWith(prefix));
  return (
    <SessionProvider user={user}>
      <ToastProvider>
        <PlayerProvider key={user?.id ?? 'guest'} viewerId={user?.id ?? null}>
          <ClientPerformance />
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
          >
            {locale === 'ar' ? 'تخطَّ إلى المحتوى الرئيسي' : 'Skip to main content'}
          </a>
          <AmbientBackground />
          {adminMode || studioMode ? null : accountMode ? (
            <AccountSidebar locale={locale} user={user} />
          ) : useMagicPathShell ? (
            <>
              <MagicPathHomeSidebar
                locale={locale}
                user={user}
                podcastMode={podcastMode}
              />
              <MagicPathHomeListeningRail locale={locale} podcastMode={podcastMode} />
            </>
          ) : (
            <DesktopChrome user={user} podcastMode={false} />
          )}
          <div
            className={`oddio-workspace relative z-10 w-full min-w-0 max-w-full overflow-x-clip ${adminMode ? 'admin-live-workspace' : studioMode ? 'studio-live-workspace' : accountMode ? 'ac-live-workspace' : useMagicPathShell ? 'mp2-workspace' : `lg:ps-[244px] ${podcastMode ? 'oddio-podcast-workspace 2xl:pe-0' : '2xl:pe-[300px]'}`}`}
          >
            {studioMode ? (
              <AccountHeader
                locale={locale}
                user={user}
                contentLanguage={contentLanguage}
                workspace="studio"
              />
            ) : adminMode ? (
              <AccountHeader
                locale={locale}
                user={user}
                contentLanguage={contentLanguage}
                workspace="admin"
              />
            ) : accountMode ? (
              <AccountHeader
                locale={locale}
                user={user}
                contentLanguage={contentLanguage}
              />
            ) : useMagicPathShell ? (
              <MagicPathHomeHeader
                locale={locale}
                user={user}
                contentLanguage={contentLanguage}
              />
            ) : (
              <>
                <MobileHeader user={user} contentLanguage={contentLanguage} />
                <DesktopTopBar contentLanguage={contentLanguage} />
                <PlayerBar />
              </>
            )}
            {studioMode || adminMode ? (
              <div
                className={studioMode ? 'studio-player-dock' : 'admin-player-dock'}
                aria-label={
                  locale === 'ar'
                    ? studioMode
                      ? 'مشغل Oddio في استوديو الفنان'
                      : 'مشغل Oddio في لوحة الإدارة'
                    : studioMode
                      ? 'Oddio player in artist studio'
                      : 'Oddio player in admin console'
                }
              >
                <MagicPathHomeBottomPlayer locale={locale} podcastMode={false} />
              </div>
            ) : null}
            <main
              id="main"
              tabIndex={-1}
              className={`oddio-main-content mx-auto w-full max-w-[1720px] px-4 pt-6 sm:px-6 lg:px-7 2xl:px-8 pb-6 lg:pb-10 ${adminMode ? 'admin-live-content' : studioMode ? 'studio-live-content' : accountMode ? 'ac-main-content' : ''}`}
            >
              {children}
            </main>
            <Footer locale={locale} />
          </div>
          {useMagicPathShell && !adminMode && !studioMode ? (
            <MagicPathHomeBottomPlayer locale={locale} podcastMode={podcastMode} />
          ) : null}
          {useMagicPathShell && !adminMode && !studioMode && !accountMode ? <OddioMobileDock locale={locale} user={user} podcastMode={podcastMode} /> : null}
          <DeferredFullPlayer />
          {!useMagicPathShell ? <MobileNav /> : null}
          {user ? (
            <DeferredFavoriteGenres
              locale={locale}
              pathname={pathname}
              userId={user.id}
            />
          ) : null}
        </PlayerProvider>
      </ToastProvider>
    </SessionProvider>
  );
}
