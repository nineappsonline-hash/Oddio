import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { EmptyState } from '@/components/ui/EmptyState';
import { ButtonLink } from '@/components/ui/Button';
import { StudioNavigation } from '@/components/studio/StudioNavigation';
import './studio-charcoal.css';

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
      className="oddio-compact-workspace studio-shell studio-charcoal min-w-0 rounded-[20px] border border-[#393951] bg-[#202035] p-4 text-white sm:p-6"
    >
      <header className="studio-charcoal-header mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#393951] pb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[.16em] text-[#a5a5bb]">
            {locale === 'ar' ? 'ODDIO / استوديو الفنان' : 'ODDIO / ARTIST STUDIO'}
          </p>
          <h1 className="mt-2 text-[24px] font-extrabold tracking-tight text-white sm:text-[30px]">
            {locale === 'ar' ? 'استوديو الفنان' : 'Artist Studio'}
          </h1>
        </div>
        <Link
          href={`/${locale}/studio/tracks/new`}
          className="studio-charcoal-primary inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-bold"
        >
          {locale === 'ar' ? '+ رفع أغنية' : '+ Upload track'}
        </Link>
      </header>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[215px_minmax(0,1fr)] xl:gap-7">
        <div className="min-w-0 lg:sticky lg:top-24">
          <StudioNavigation locale={locale} />
        </div>
        <main id="studio-content" className="studio-console-content min-w-0 space-y-3">
          {children}
        </main>
      </div>
    </div>
  );
}
