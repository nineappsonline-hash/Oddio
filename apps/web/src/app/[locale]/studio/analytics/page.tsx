import { redirect } from 'next/navigation';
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
import { EmptyState } from '@/components/ui/EmptyState';
import { formatNumber } from '@/lib/utils';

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
    title: t('studio.analytics'),
    description: t('studio.analyticsTitle'),
    path: '/studio/analytics',
    noindex: true,
  });
}

export default async function StudioAnalyticsPage({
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
  const data = getStudioData(demoMode ? readDb() : await loadDbFromSupabase(), user, {
    demoDailyLimit: env.uploadDailyLimit,
  });
  const top = [...data.tracks]
    .sort((a, b) => b.qualifiedPlays - a.qualifiedPlays)
    .slice(0, 10);

  return (
    <div className="studio-workspace space-y-3">
      <header className="rounded-xl border border-[#424242] bg-[#171717] p-3 sm:p-4">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#dedede]">
          PERFORMANCE / CATALOG
        </p>
        <h2 className="mt-2 text-2xl font-black text-white">
          {locale === 'ar' ? 'أداء أغانيك' : 'Your music performance'}
        </h2>
        <p className="mt-2 text-xs text-[#dedede]">
          {locale === 'ar'
            ? 'إحصائيات المحتوى الخاص بك فقط.'
            : 'Analytics for your own artist catalog.'}
        </p>
      </header>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={t('studio.totalPlays')}
          value={formatNumber(data.analytics.qualifiedPlays, locale)}
        />
        <Stat
          label={t('studio.totalLikes')}
          value={formatNumber(data.analytics.likes, locale)}
        />
        <Stat
          label={t('studio.totalFollowers')}
          value={formatNumber(data.analytics.followers, locale)}
        />
        <Stat
          label={t('studio.recentReleases')}
          value={formatNumber(data.analytics.releases, locale)}
        />
      </div>
      <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
        {t('studio.analyticsTitle')}
      </h2>
      {top.length === 0 ? (
        <EmptyState title={t('studio.noTracks')} />
      ) : (
        <div className="card divide-y divide-white/[.08] overflow-hidden rounded-xl border border-[#424242] bg-[#202020]">
          {top.map((track) => (
            <div
              key={track.id}
              className="flex items-center justify-between gap-3 p-3 text-sm"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{track.title}</p>
                <p className="text-xs text-muted">{track.artist?.name}</p>
              </div>
              <span className="tabular-nums text-muted">
                {formatNumber(track.qualifiedPlays, locale)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
