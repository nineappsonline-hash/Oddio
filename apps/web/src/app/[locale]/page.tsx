import { filterMusicDb, getContentLanguagePreference } from '@/lib/content-language';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Disc3 } from 'lucide-react';
import type { Locale } from '@ai-music/contracts';
import { getHomeData } from '@/lib/data/queries';
import { recommendTracks } from '@/lib/data/recommendations';
import { getRecentHomeTracks } from '@/lib/data/home-recent';
import { getFollowedArtistReleases } from '@/lib/data/followed-releases';
import { DiscoveryMixShelf } from '@/components/music/DiscoveryMixShelf';
import { ContinueListeningHome } from '@/components/music/ContinueListeningHome';
import { FollowedReleasesHome } from '@/components/music/FollowedReleasesHome';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { getViewer } from '@/lib/auth/session';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { Artwork } from '@/components/ui/Artwork';
import { TrackCard } from '@/components/music/TrackCard';
import { TrackRow } from '@/components/music/TrackRow';
import { PlayButton } from '@/components/player/PlayButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { notFound } from 'next/navigation';
import { OddioGlyph } from '@/components/ui/OddioGlyph';
import '../oddio-magicpath.css';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale: Locale = isLocale(locale) ? locale : 'en';
  const t = createTranslator(safeLocale);
  return buildMetadata({
    locale: safeLocale,
    title: t('app.name'),
    description: t('home.heroSubtitle'),
    path: '',
  });
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const ar = locale === 'ar';
  const t = createTranslator(locale);
  // Independent session and language lookups should not block each other.
  const [viewer, contentLanguage] = await Promise.all([
    getViewer(),
    getContentLanguagePreference(),
  ]);
  const db = filterMusicDb(
    demoMode
      ? readDb()
      : await loadDbFromSupabase({ homeOnly: true, homeViewerId: viewer.userId }),
    contentLanguage,
  );
  const data = getHomeData(db, viewer);
  const recommended = recommendTracks(db, viewer, 20);
  const publicRecommended = viewer.userId
    ? recommendTracks(db, { userId: null, roles: [] }, 20)
    : recommended;
  const recentTracks = getRecentHomeTracks(db, viewer, 8);
  const followedReleases = getFollowedArtistReleases(db, viewer, 8);
  const hero = data.hero;
  const heroQueue = hero
    ? [
        hero,
        ...data.trending.filter((item) => item.id !== hero.id),
        ...data.latest.filter((item) => item.id !== hero.id),
      ]
    : data.trending;

  return (
    <div className="oddio-home-dashboard oddio-magicpath-home oddio-home-minimal">
      <div className="oddio-home-feature-grid">
        <section
          className="oddio-featured-stage"
          aria-label={ar ? 'الأغنية المختارة' : 'Featured track'}
        >
          <div className="oddio-featured-waves" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="oddio-featured-copy">
            <p className="oddio-stage-label">
              <OddioGlyph name="soundspace" size={15} />
              {ar ? 'اختيار أوديو' : 'THE ODDIO EDIT'}
            </p>
            <h2>
              {hero ? hero.title : ar ? 'موسيقى تستاهل تسمعها.' : 'Music worth hearing.'}
            </h2>
            <p className="oddio-featured-subtitle">
              {hero
                ? (hero.artist?.name ?? t('home.heroSubtitle'))
                : ar
                  ? 'استكشف عالم من الأغاني الأصلية المصنوعة بالذكاء الاصطناعي.'
                  : 'Discover original sounds made with AI, curated for real listening.'}
            </p>
            <div className="oddio-stage-actions">
              {hero ? (
                <PlayButton
                  track={hero}
                  queue={heroQueue}
                  size="lg"
                  className="oddio-stage-play"
                />
              ) : null}
              <Link href={`/${locale}/discover`} className="oddio-stage-secondary">
                {ar ? 'اكتشف الأغاني' : 'Discover tracks'}{' '}
                <ArrowRight size={16} className="rtl:-scale-x-100" />
              </Link>
            </div>
          </div>
          <div className="oddio-featured-visual" aria-hidden={!hero}>
            <div className="oddio-featured-disc" aria-hidden="true" />
            {hero ? (
              <Artwork
                title={hero.title}
                url={hero.artwork.url}
                accent={hero.artwork.accent}
                className="oddio-featured-album"
                priority
                rounded="rounded-[1.4rem]"
              />
            ) : (
              <Disc3
                className="oddio-featured-placeholder"
                strokeWidth={0.75}
                aria-hidden="true"
              />
            )}
          </div>
        </section>
      </div>
      <ContinueListeningHome locale={locale} />
      {viewer.userId && recentTracks.length > 0 ? (
        <section
          className="oddio-dashboard-section"
          aria-label={ar ? 'استمعت مؤخرًا' : 'Recently played'}
        >
          <div className="oddio-section-title-row">
            <div>
              <p className="oddio-home-minimal-eyebrow">
                {ar ? 'كمّل مع موسيقاك' : 'PICK UP WHERE YOU LEFT OFF'}
              </p>
              <h2>{ar ? 'سمعتها مؤخرًا' : 'Recently played'}</h2>
                </div>
            <Link href={`/${locale}/library`} className="oddio-section-action">
              {ar ? 'مكتبتك' : 'Your library'}{' '}
              <ArrowRight size={16} className="rtl:-scale-x-100" />
            </Link>
          </div>
          <div className="oddio-explore-results-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {recentTracks.map((track) => (
              <TrackCard key={track.id} track={track} queue={recentTracks} />
            ))}
          </div>
        </section>
      ) : null}

      {recommended.tracks.length > 0 ? (
        <DiscoveryMixShelf
          tracks={recommended.tracks}
          publicTracks={publicRecommended.tracks}
          genres={db.genres
            .filter((genre) => genre.active)
            .map((genre) => ({ id: genre.id, name: ar ? genre.labelAr : genre.labelEn }))}
          personalized={recommended.personalized}
          locale={locale}
          viewerId={viewer.userId}
        />
      ) : null}

      <div className="oddio-home-minimal-grid">
        <section className="oddio-dashboard-section">
          <div className="oddio-section-title-row">
            <div>
              <p className="oddio-home-minimal-eyebrow">{ar ? 'الناس بتسمع إيه' : 'ON REPEAT'}</p>
              <h2>{ar ? 'الأكثر استماعًا' : 'Trending now'}</h2>
            </div>
            <Link href={`/${locale}/charts`} className="oddio-section-action">
              {ar ? 'الترتيب' : 'Charts'}{' '}
              <ArrowRight size={16} className="rtl:-scale-x-100" />
            </Link>
          </div>
          {data.trending.length ? (
            <div className="oddio-track-list">
              {data.trending.slice(0, 5).map((track, index) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  queue={data.trending}
                  index={index}
                  locale={locale}
                />
              ))}
            </div>
          ) : (
            <EmptyState title={t('common.noResults')} />
          )}
        </section>
        <section className="oddio-dashboard-section oddio-releases-section">
          <div className="oddio-section-title-row">
            <div>
              <p className="oddio-home-minimal-eyebrow">
                {ar ? 'لسه نازلة' : 'HOT OFF THE STUDIO'}
              </p>
              <h2>{ar ? 'أحدث الإصدارات' : 'New releases'}</h2>
            </div>
            <Link
              href={`/${locale}/discover?sort=newest`}
              className="oddio-section-action"
            >
              {ar ? 'كل الجديد' : 'See all'}{' '}
              <ArrowRight size={16} className="rtl:-scale-x-100" />
            </Link>
          </div>
          {data.latest.length ? (
            <div className="oddio-release-grid">
              {data.latest.slice(0, 4).map((track) => (
                <TrackCard key={track.id} track={track} queue={data.latest} />
              ))}
            </div>
          ) : (
            <EmptyState title={t('common.noResults')} />
          )}
        </section>
      </div>
      <Link href={`/${locale}/discover`} className="oddio-home-minimal-discover">
        {ar ? 'اكتشف موسيقى أكتر' : 'Explore more music'}
        <ArrowUpRight size={17} aria-hidden="true" />
      </Link>
    </div>
  );
}
