import { redirect } from 'next/navigation';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { CheckCircle2 } from 'lucide-react';
import { Avatar } from '@/components/ui/Artwork';
import { AccountSections } from '@/components/settings/AccountSections';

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
    title: t('settings.title'),
    description: t('settings.profile'),
    path: '/settings',
    noindex: true,
  });
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const user = await getSessionUser();
  if (!user)
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/settings`)}`);
  const ar = locale === 'ar';
  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="ac-live-account min-w-0 space-y-3 pb-4 text-white"
    >
      <header className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.18em] text-[#7daab6]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#609caf]" /> PERSONAL SPACE /
            ODDIO
          </p>
          <h1 className="mt-1 text-[23px] font-black tracking-tight text-white sm:text-[28px]">
            {ar ? 'حسابك. موسيقاك.' : 'Your account. Your sound.'}
            <span className="text-[#639baa]">.</span>
          </h1>
          <p className="mt-2 text-xs text-[#8c9ca3]">
            {ar
              ? 'كل اللي محتاجه، من غير زحمة.'
              : 'Everything you need, nothing you don’t.'}
          </p>
        </div>
        <span className="rounded-full border border-[#324248] bg-[#161e21] px-3 py-2 text-[10px] font-bold text-[#9db8c0]">
          ✦ {ar ? 'مساحتك' : 'YOUR SPACE'}
        </span>
      </header>
      <section className="oddio-ui-surface relative overflow-hidden p-3 sm:p-4">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -end-20 -top-20 h-52 w-52 rounded-full bg-[#174e5c]/10 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl border border-[#445c66] bg-[#234350] p-1">
            <Avatar name={user.displayName} className="h-full w-full text-2xl" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#7fabb7]">
              {ar ? 'هويتك على ODDIO' : 'YOUR ODDIO IDENTITY'}
            </p>
            <h2 dir="auto" className="mt-1 break-words text-xl font-black text-white">
              {user.displayName}
            </h2>
            <p className="mt-1.5 break-all text-xs text-[#9babb3]">{user.email}</p>
          </div>
          <span className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[#3a555f] bg-[#1a292e] px-3 text-[10px] font-bold text-[#afcbd3]">
            <CheckCircle2 size={15} />
            {ar ? 'حساب نشط' : 'Account active'}
          </span>
        </div>
      </section>
      <AccountSections user={user} locale={locale} />
    </div>
  );
}
