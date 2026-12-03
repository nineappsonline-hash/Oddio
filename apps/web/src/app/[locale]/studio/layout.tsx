import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { EmptyState } from '@/components/ui/EmptyState';
import { ButtonLink } from '@/components/ui/Button';
import { StudioNavigation } from '@/components/studio/StudioNavigation';

export default async function StudioLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const t = createTranslator(locale);
  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/studio`)}`);
  if (!user.isArtistManager)
    return (
      <EmptyState
        title={t('studio.applyFirst')}
        body={t('apply.subtitle')}
        action={
          <ButtonLink href={`/${locale}/apply/artist`} size="sm">
            {t('nav.apply')}
          </ButtonLink>
        }
      />
    );
  return (
    <div
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="oddio-compact-workspace studio-shell studio-shell-clean min-w-0 rounded-[20px] border border-[#29353a] bg-[#101416] p-3 text-white sm:p-5 lg:p-5"
    >
      <header className="studio-clean-header mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#28363a] pb-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-[29px]">
            {locale === 'ar' ? 'استوديو الفنان' : 'Artist Studio'}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/${locale}/studio/insights`} className="studio-header-secondary">
            {locale === 'ar' ? 'التحليلات' : 'Insights'}
          </Link>
          <Link href={`/${locale}/studio/tracks/new`} className="studio-header-primary">
            {locale === 'ar' ? 'رفع أغنية' : 'Upload track'}
          </Link>
        </div>
      </header>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[205px_minmax(0,1fr)] xl:gap-5">
        <div className="min-w-0 lg:sticky lg:top-24">
          <StudioNavigation locale={locale} />
        </div>
        <main
          id="studio-content"
          className="studio-console-content min-w-0 space-y-3 [&_.card]:border-[#334047] [&_.card]:bg-[#171c20] [&_.card]:shadow-none [&_.input]:border-[#3a4850] [&_.input]:bg-[#0f161a] [&_.input]:text-white"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
