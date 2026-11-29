import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  BarChart3,
  Heart,
  Mic2,
  Users,
  UserRoundPen,
  Disc3,
  ClipboardCheck,
  ArrowUpRight,
} from 'lucide-react';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { getStudioData } from '@/lib/data/queries';
import { env } from '@/lib/env';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { Stat } from '@/components/ui/Stat';
import { Badge } from '@/components/ui/Badge';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { StudioTrackActions } from '@/components/studio/StudioTrackActions';
import { formatDate, formatNumber } from '@/lib/utils';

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
    title: t('studio.title'),
    description: t('studio.subtitle'),
    path: '/studio',
    noindex: true,
  });
}

export default async function StudioDashboard({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const t = createTranslator(locale);
  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login`);
  if (!user.isArtistManager) redirect(`/${locale}/apply/artist`);
  const db = demoMode ? readDb() : await loadDbFromSupabase();
  const data = getStudioData(db, user, { demoDailyLimit: env.uploadDailyLimit });

  return (
    <div className="studio-dashboard space-y-3">
      <header className="oddio-ui-surface flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#93cedd]">
            CREATOR COMMAND CENTER / YOUR MUSIC
          </p>
          <h2 className="mt-1 text-xl font-black tracking-tight text-white sm:text-2xl">
            {locale === 'ar'
              ? 'موسيقاك، كلها في مكان واحد'
              : 'Your music, all in one place'}
            <span className="text-[#78bfd0]">.</span>
          </h2>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[#9dbbc6]">
            {locale === 'ar'
              ? 'تابع إصداراتك وحالة المراجعة وجمهورك، وابدأ أي مهمة بضغطة واحدة.'
              : 'Track releases, reviews and your audience. Start any creator task in one click.'}
          </p>
        </div>
        <Link
          href={`/${locale}/studio/tracks/new`}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#427e90] bg-[#164b5c] px-4 text-xs font-extrabold text-white hover:bg-[#1e6074]"
        >
          <ArrowUpRight size={17} />
          {t('studio.uploadTrack')}
        </Link>
      </header>

      {data.tracks.some((track) =>
        ['changes_requested', 'rejected'].includes(track.reviewStatus),
      ) ? (
        <Link
          href={`/${locale}/studio/tracks`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#7c6044] bg-[#2e2923] p-4 text-xs text-[#e9c394] hover:bg-[#3b3024]"
        >
          <span className="font-bold">
            {locale === 'ar'
              ? 'عندك إصدارات تحتاج متابعة أو تعديلات قبل النشر.'
              : 'Some releases need changes or attention before publishing.'}
          </span>
          <span className="inline-flex items-center gap-2 font-extrabold">
            {locale === 'ar' ? 'راجع الإصدارات' : 'Review releases'}{' '}
            <ArrowUpRight size={16} />
          </span>
        </Link>
      ) : null}

      <section
        aria-label={locale === 'ar' ? 'الوصول السريع' : 'Creator quick actions'}
        className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
      >
        {[
          {
            href: `/${locale}/studio/tracks`,
            icon: Disc3,
            title: locale === 'ar' ? 'إدارة الأغاني' : 'Manage tracks',
            detail: `${data.tracks.length} ${locale === 'ar' ? 'أغنية' : 'tracks'}`,
          },
          {
            href: `/${locale}/podcasts/manage`,
            icon: Mic2,
            title: locale === 'ar' ? 'سلاسل البودكاست' : 'Podcast series',
            detail: locale === 'ar' ? 'السلاسل والحلقات' : 'Series & episodes',
          },
          {
            href: `/${locale}/studio/artists`,
            icon: UserRoundPen,
            title: locale === 'ar' ? 'ملفات الفنانين' : 'Artist profiles',
            detail: `${data.artists.length} ${locale === 'ar' ? 'فنان' : 'artists'}`,
          },
          {
            href: `/${locale}/studio/insights`,
            icon: BarChart3,
            title: locale === 'ar' ? 'تحليلات الفنان' : 'Artist insights',
            detail: locale === 'ar' ? 'أداء آخر 7 و30 يوم' : '7 / 30 day insights',
          },
          {
            href: `/${locale}/studio/albums`,
            icon: Disc3,
            title: locale === 'ar' ? 'الألبومات' : 'Albums',
            detail: locale === 'ar' ? 'إدارة إصداراتك' : 'Manage releases',
          },
          {
            href: `/${locale}/studio/verification`,
            icon: ClipboardCheck,
            title: locale === 'ar' ? 'التوثيق' : 'Verification',
            detail: locale === 'ar' ? 'حالة التوثيق' : 'Identity status',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group oddio-ui-surface flex min-h-[66px] items-center gap-2 p-2.5 transition hover:border-[#467684] hover:bg-[#1c3038]"
            >
              <span className="oddio-ui-icon">
                <Icon size={21} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-sm font-bold text-[#effaff]">
                  {item.title}
                </strong>
                <small className="mt-1.5 block text-[10px] text-[#90b1bd]">
                  {item.detail}
                </small>
              </span>
              <ArrowUpRight
                className="shrink-0 text-[#7da8b9] group-hover:text-[#b5e4ef]"
                size={16}
              />
            </Link>
          );
        })}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={t('studio.totalPlays')}
          value={formatNumber(data.analytics.qualifiedPlays, locale)}
          icon={<BarChart3 className="h-4 w-4" />}
        />
        <Stat
          label={t('studio.totalLikes')}
          value={formatNumber(data.analytics.likes, locale)}
          icon={<Heart className="h-4 w-4" />}
        />
        <Stat
          label={t('studio.totalFollowers')}
          value={formatNumber(data.analytics.followers, locale)}
          icon={<Users className="h-4 w-4" />}
        />
        <Stat
          label={t('studio.recentReleases')}
          value={formatNumber(data.analytics.releases, locale)}
          icon={<Mic2 className="h-4 w-4" />}
        />
      </div>

      <div className="oddio-ui-surface flex flex-wrap items-center justify-between gap-3 p-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            {t('studio.quota')}
          </p>
          <p className="mt-1 text-sm text-ink">
            {t('studio.quotaRemaining', {
              remaining: String(data.quota.remaining),
              limit: String(data.quota.dailyLimit),
            })}
          </p>
        </div>
        <div className="h-2 w-48 overflow-hidden rounded-pill bg-white/10">
          <div
            className="h-full rounded-pill bg-[#428da4]"
            style={{
              width: `${Math.min(100, (data.quota.usedToday / Math.max(1, data.quota.dailyLimit)) * 100)}%`,
            }}
          />
        </div>
        <Link
          href={`/${locale}/studio/tracks/new`}
          className="text-sm font-semibold text-primary hover:underline"
        >
          {t('studio.uploadTrack')}
        </Link>
      </div>

      {data.artists.length === 0 ? (
        <EmptyState
          title={t('studio.noArtists')}
          action={
            <Link
              href={`/${locale}/studio/artists/new`}
              className="rounded-pill bg-primary px-4 py-2 text-sm font-semibold text-white"
            >
              {t('studio.newArtist')}
            </Link>
          }
        />
      ) : null}

      <section>
        <SectionHeader
          title={t('studio.trackList')}
          action={
            <Link
              href={`/${locale}/studio/tracks`}
              className="text-sm font-semibold text-primary hover:underline"
            >
              {t('common.viewAll')}
            </Link>
          }
        />
        {data.tracks.length === 0 ? (
          <EmptyState title={t('studio.noTracks')} />
        ) : (
          <div className="oddio-ui-surface divide-y divide-white/[.08] overflow-hidden">
            {data.tracks.slice(0, 6).map((track) => (
              <div key={track.id} className="oddio-ui-list-row flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{track.title}</p>
                  <p className="text-xs text-muted">
                    {track.artist?.name} · {formatDate(track.updatedAt, locale)}
                  </p>
                </div>
                <Badge
                  tone={
                    track.reviewStatus === 'approved'
                      ? 'success'
                      : track.reviewStatus === 'rejected'
                        ? 'danger'
                        : track.reviewStatus === 'changes_requested'
                          ? 'warning'
                          : 'neutral'
                  }
                >
                  {t(`studio.status.${track.reviewStatus}`)}
                </Badge>
                <span className="text-xs tabular-nums text-muted">
                  {formatNumber(track.qualifiedPlays, locale)}
                </span>
                {track.audio?.objectKey ? (
                  <div className="w-full rounded-xl border border-white/10 bg-black/20 p-3">
                    <p className="mb-2 text-xs font-medium text-muted">
                      {locale === 'ar'
                        ? 'اسمع أغنيتك قبل الموافقة'
                        : 'Listen to your uploaded song — including pending review'}
                    </p>
                    <audio
                      controls
                      preload="none"
                      className="w-full"
                      controlsList="nodownload"
                      src={`/api/studio/tracks/${track.id}/preview`}
                    >
                      Your browser does not support audio playback.
                    </audio>
                  </div>
                ) : (
                  <p className="w-full text-xs text-amber-300">
                    {locale === 'ar'
                      ? 'الملف الصوتي غير متاح حاليًا'
                      : 'Audio file is not available yet.'}
                  </p>
                )}
                <StudioTrackActions
                  trackId={track.id}
                  canSubmit={['draft', 'changes_requested', 'ready_for_review'].includes(
                    track.reviewStatus,
                  )}
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
