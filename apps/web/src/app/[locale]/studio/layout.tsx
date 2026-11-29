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
      className="oddio-compact-workspace studio-shell min-w-0 rounded-[24px] border border-[#29353a] bg-[#101416] p-3 text-white sm:p-5 lg:p-4"
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#303b41] pb-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.2em] text-[#91bfcb]">
            ODDIO / CREATOR COMMAND CENTER
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {locale === 'ar' ? 'استوديو الفنان' : 'Artist Studio'}
            <span className="text-[#71b7c9]">.</span>
          </h1>
          <p className="mt-1 text-xs text-[#9db4bf]">
            {locale === 'ar'
              ? 'إدارتك لكل أعمالك الفنية في مكان واحد.'
              : 'Your music, releases and audience in one workspace.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${locale}/studio/insights`}
            className="inline-flex min-h-10 items-center rounded-xl border border-[#34505b] bg-[#182b32] px-4 text-xs font-bold text-[#c1e5ef]"
          >
            {locale === 'ar' ? 'التحليلات' : 'Insights'}
          </Link>
          <Link
            href={`/${locale}/podcasts/manage`}
            className="inline-flex min-h-10 items-center rounded-xl border border-[#3b6473] bg-[#1a3540] px-4 text-xs font-bold text-[#c1e5ef]"
          >
            {locale === 'ar' ? 'البودكاست' : 'Podcasts'}
          </Link>
          <ButtonLink href={`/${locale}/studio/tracks/new`} size="sm">
            {t('studio.uploadTrack')}
          </ButtonLink>
        </div>
      </header>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)] xl:gap-7">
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
