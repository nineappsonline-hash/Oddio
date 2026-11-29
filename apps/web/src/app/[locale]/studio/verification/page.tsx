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
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { VerificationButton } from '@/components/studio/StudioTrackActions';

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
    title: t('studio.verification'),
    description: t('studio.verificationBody'),
    path: '/studio/verification',
    noindex: true,
  });
}

export default async function StudioVerificationPage({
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

  return (
    <div className="studio-workspace space-y-5">
      <header className="rounded-xl border border-[#3a5f6d] bg-[#101e25] p-3 sm:p-4">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#8fc6d5]">
          ARTIST IDENTITY / VERIFICATION
        </p>
        <h2 className="mt-2 text-2xl font-black text-white">
          {locale === 'ar' ? 'توثيق الفنان' : 'Artist verification'}
        </h2>
        <p className="mt-2 text-xs text-[#a0c0cb]">
          {locale === 'ar'
            ? 'تابع حالة توثيق ملفاتك الفنية.'
            : 'Review the status of your artist identity verification.'}
        </p>
      </header>
      <p className="max-w-2xl text-sm text-muted">{t('studio.verificationBody')}</p>
      {data.artists.length === 0 ? (
        <EmptyState title={t('studio.noArtists')} />
      ) : (
        <div className="card divide-y divide-white/[.08] overflow-hidden rounded-xl border border-[#345665] bg-[#172d37]">
          {data.artists.map((artist) => {
            const request = data.verificationRequests.find(
              (item) => item.artistId === artist.id,
            );
            const approved = artist.verificationStatus === 'approved';
            const pending = request?.status === 'pending';
            return (
              <div
                key={artist.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-ink">{artist.name}</p>
                  <p className="text-xs text-muted">{artist.verificationStatus}</p>
                </div>
                {approved ? (
                  <Badge tone="cyan">{t('studio.verificationApproved')}</Badge>
                ) : pending ? (
                  <Badge tone="warning">{t('studio.verificationPending')}</Badge>
                ) : (
                  <VerificationButton artistId={artist.id} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
