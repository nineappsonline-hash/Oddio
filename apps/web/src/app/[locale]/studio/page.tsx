import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BarChart3, Heart, Mic2, Users, ArrowUpRight } from 'lucide-react';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { demoMode, env } from '@/lib/env';
import { getStudioData } from '@/lib/data/queries';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { Stat } from '@/components/ui/Stat';
import { Badge } from '@/components/ui/Badge';
import { SectionHeader } from '@/components/ui/SectionHeader';
import './studio-overview.css';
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
    <div className="studio-dashboard studio-dashboard-clean space-y-5">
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
        aria-label={locale === 'ar' ? 'ملخص الأداء' : 'Performance overview'}
        className="studio-overview-stats grid grid-cols-2 gap-3 xl:grid-cols-4"
      >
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
      </section>

      <details className="studio-quota-details">
        <summary>
          {locale === 'ar' ? 'حصة الرفع اليومية' : 'Daily upload allowance'}
        </summary>
        <div className="studio-quota-body">
          <p>
            {locale === 'ar' ? 'المستخدم اليوم' : 'Used today'}:{' '}
            {formatNumber(data.quota.usedToday, locale)}
          </p>
          <p>
            {locale === 'ar' ? 'الحد اليومي' : 'Daily limit'}:{' '}
            {data.quota.dailyLimit >= 1000000
              ? locale === 'ar'
                ? 'غير محدود عمليًا'
                : 'No practical limit'
              : formatNumber(data.quota.dailyLimit, locale)}
          </p>
        </div>
      </details>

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
          title={locale === 'ar' ? 'آخر الأغاني' : 'Recent tracks'}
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
          <div className="studio-recent-tracks oddio-ui-surface divide-y divide-white/[.08] overflow-hidden">
            {data.tracks.slice(0, 4).map((track) => (
              <div key={track.id} className="oddio-ui-list-row flex-wrap gap-3">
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
                  <details className="studio-track-preview w-full">
                    <summary>
                      {locale === 'ar' ? 'استمع للمعاينة' : 'Preview audio'}
                    </summary>
                    <audio
                      controls
                      preload="none"
                      className="mt-3 w-full"
                      controlsList="nodownload"
                      src={`/api/studio/tracks/${track.id}/preview`}
                    >
                      Your browser does not support audio playback.
                    </audio>
                  </details>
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
