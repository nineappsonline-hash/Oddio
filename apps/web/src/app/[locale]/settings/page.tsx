import { redirect } from 'next/navigation';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import Link from 'next/link';
import { ArrowUpRight, Headphones, Music2, ShieldCheck, UserRound, Settings2 } from 'lucide-react';
import { Avatar } from '@/components/ui/Artwork';
import { SettingsForm } from '@/components/settings/SettingsForm';
import { FavoriteGenresSelector } from '@/components/onboarding/FavoriteGenresSelector';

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
  const t = createTranslator(locale);
  const user = await getSessionUser();
  if (!user)
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/settings`)}`);

  const ar = locale === 'ar';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="oddio-settings-shell min-w-0 overflow-hidden rounded-[24px] border border-[#2d4e5c] bg-[radial-gradient(ellipse_at_85%_0%,rgba(22,82,102,.23),transparent_46%),#0d1a21] p-3 text-white sm:p-5 lg:p-7">
      <header className="flex flex-wrap items-end justify-between gap-5 rounded-[20px] border border-[#375d6d] bg-[linear-gradient(125deg,#1e3b49,#112630_75%)] p-5 sm:p-7">
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-[18px] border border-[#4c8293] bg-[#214b5c] p-1.5 shadow-[0_8px_30px_rgba(0,0,0,.15)] sm:h-[76px] sm:w-[76px]">
            <Avatar name={user.displayName} className="h-full w-full text-2xl" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#93cddd]">ODDIO / MY ACCOUNT</p>
            <h1 dir="auto" className="mt-2 break-words text-2xl font-black tracking-tight text-white sm:text-3xl">{user.displayName}<span className="text-[#79c4d8]">.</span></h1>
            <p className="mt-1 break-all text-xs text-[#a9c6d0]">{user.email}</p>
          </div>
        </div>
        <span className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[#477789] bg-[#1c4555] px-3 text-[11px] font-bold text-[#c7ecf5]">
          <UserRound size={15} /> {ar ? 'حساب Oddio' : 'Oddio account'}
        </span>
      </header>

      <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(265px,1fr)]">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="settings-profile-heading" className="rounded-[20px] border border-[#345664] bg-[#152a34] p-4 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#447487] bg-[#204a5b] text-[#b4e7f1]"><Settings2 size={20} /></span>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[.17em] text-[#8dbdcb]">PROFILE & PREFERENCES</p>
                <h2 id="settings-profile-heading" className="mt-1 text-lg font-black text-white">{ar ? 'بيانات الحساب والتفضيلات' : 'Account details & preferences'}</h2>
                <p className="mt-1 text-xs text-[#9dbbc7]">{ar ? 'عدّل اسمك ولغتك وإعدادات بلدك.' : 'Manage your name, preferred language and country.'}</p>
              </div>
            </div>
            <SettingsForm user={user} locale={locale} />
          </section>

          <section className="rounded-[20px] border border-[#395764] bg-[#142730] p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#3d6d7c] bg-[#1c4050] text-[#a5d6e4]"><ShieldCheck size={19}/></span>
              <div>
                <h2 className="text-sm font-extrabold text-white">{t('settings.privacy')}</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#a2bdc8]">{t('settings.privacyBody')}</p>
              </div>
            </div>
            <p className="mt-4 rounded-xl border border-[#725748] bg-[#332c27] px-4 py-3 text-xs leading-6 text-[#f0c6ae]">{t('settings.deleteWarning')}</p>
          </section>
        </div>

        <aside className="min-w-0 space-y-5">
          <section className="rounded-[20px] border border-[#355966] bg-[linear-gradient(140deg,#1c3b47,#132934)] p-5">
            <p className="text-[10px] font-extrabold uppercase tracking-[.17em] text-[#8fc5d4]">{ar ? 'اختصارات الحساب' : 'ACCOUNT SHORTCUTS'}</p>
            <h2 className="mt-2 text-lg font-extrabold text-white">{ar ? 'كل حاجة في مكان واحد' : 'Quick access'}</h2>
            <div className="mt-4 space-y-2">
              {user.isArtistManager ? (
                <Link href={`/${locale}/studio`} className="group flex min-h-14 items-center gap-3 rounded-xl border border-[#42788b] bg-[#205062] px-3 text-[#e1f8fc] transition hover:bg-[#28667b]">
                  <Music2 size={19} className="shrink-0 text-[#acdfea]"/>
                  <span className="min-w-0 flex-1"><strong className="block text-xs">{ar ? 'استوديو الفنان' : 'Artist Studio'}</strong><small className="mt-1 block text-[10px] text-[#b0cfda]">{ar ? 'أغانيك وإصداراتك وتحليلاتك' : 'Your tracks, releases & insights'}</small></span>
                  <ArrowUpRight size={16} className="shrink-0"/>
                </Link>
              ) : null}
              {user.roles.some(role => role === 'admin' || role === 'super_admin' || role === 'moderator') ? (
                <Link href={`/${locale}/admin`} className="group flex min-h-14 items-center gap-3 rounded-xl border border-[#3e6573] bg-[#183743] px-3 text-[#d8edf4] transition hover:bg-[#225166]">
                  <ShieldCheck size={19} className="shrink-0 text-[#a5d4e0]"/>
                  <span className="min-w-0 flex-1"><strong className="block text-xs">{ar ? 'لوحة الإدارة' : 'Admin Console'}</strong><small className="mt-1 block text-[10px] text-[#a9c8d3]">{ar ? 'إدارة المنصة والمراجعات' : 'Operations & moderation'}</small></span><ArrowUpRight size={16} className="shrink-0"/>
                </Link>
              ) : null}
              <Link href={`/${locale}/library`} className="group flex min-h-14 items-center gap-3 rounded-xl border border-[#3d6372] bg-[#18343e] px-3 text-[#dbeef4] transition hover:bg-[#225166]">
                <Headphones size={19} className="shrink-0 text-[#a6d9e6]"/><span className="min-w-0 flex-1"><strong className="block text-xs">{ar ? 'المفضلة' : 'Your favorites'}</strong><small className="mt-1 block text-[10px] text-[#a7c2cd]">{ar ? 'الموسيقى اللي بتحبها' : 'Music you love'}</small></span><ArrowUpRight size={16} className="shrink-0"/>
              </Link>
            </div>
          </section>
          <section className="rounded-[20px] border border-[#355461] bg-[#152a33] p-5">
            <p className="text-[10px] font-extrabold uppercase tracking-[.17em] text-[#8fc5d4]">DISCOVER</p>
            <h2 className="mt-2 text-sm font-bold text-white">{ar ? 'موسيقى على ذوقك' : 'Your listening taste'}</h2>
            <p className="mb-4 mt-2 text-xs leading-relaxed text-[#9fbcc6]">{ar ? 'اختار الأنواع اللي بتحبها عشان نحسّن اقتراحات Oddio.' : 'Choose your favorite genres to improve Oddio recommendations.'}</p>
            <FavoriteGenresSelector userId={user.id} locale={locale} />
          </section>
        </aside>
      </div>
    </div>
  );
}
