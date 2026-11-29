'use client';
import { useState } from 'react';
import Link from 'next/link';
import {
  Headphones,
  Heart,
  LockKeyhole,
  Music2,
  ShieldCheck,
  UserRound,
  ArrowUpRight,
  CheckCircle2,
  SlidersHorizontal,
  CircleHelp,
} from 'lucide-react';
import type { Locale, SessionUser } from '@ai-music/contracts';
import { SettingsForm } from '@/components/settings/SettingsForm';
import { FavoriteGenresSelector } from '@/components/onboarding/FavoriteGenresSelector';

export function AccountSections({ user, locale }: { user: SessionUser; locale: Locale }) {
  const [tab, setTab] = useState<'profile' | 'listening' | 'security'>('profile');
  const ar = locale === 'ar';
  const tabs = [
    { id: 'profile', en: 'Profile', ar: 'الملف الشخصي', icon: UserRound },
    { id: 'listening', en: 'Listening', ar: 'الاستماع', icon: Headphones },
    { id: 'security', en: 'Privacy', ar: 'الخصوصية', icon: LockKeyhole },
  ] as const;
  return (
    <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(270px,.8fr)]">
      <div className="min-w-0 space-y-3">
        <div
          role="tablist"
          aria-label={ar ? 'أقسام الحساب' : 'Account sections'}
          className="grid grid-cols-3 gap-1 rounded-xl border border-[#2b3438] bg-[#131719] p-1"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-1 text-xs font-bold transition ${tab === item.id ? 'border-[#3c5b66] bg-[#1b323b] text-white' : 'border-transparent text-[#929fa5] hover:bg-[#232b2f]'}`}
              >
                <Icon size={16} />
                {ar ? item.ar : item.en}
              </button>
            );
          })}
        </div>
        <section role="tabpanel" className="oddio-ui-surface min-w-0 p-3 sm:p-4">
          {tab === 'profile' ? (
            <>
              <p className="text-[10px] font-black uppercase tracking-[.17em] text-[#7da9b4]">
                01 / PROFILE DETAILS
              </p>
              <h2 className="mt-2 text-xl font-extrabold text-white">
                {ar ? 'بيانات الحساب' : 'Personal information'}
              </h2>
              <p className="mb-3 mt-1 text-xs text-[#8c9da5]">
                {ar
                  ? 'خلي بياناتك على Oddio محدثة.'
                  : 'Keep your Oddio identity up to date.'}
              </p>
              <SettingsForm user={user} locale={locale} />
            </>
          ) : tab === 'listening' ? (
            <>
              <p className="text-[10px] font-black uppercase tracking-[.17em] text-[#7da9b4]">
                02 / LISTENING
              </p>
              <h2 className="mt-2 text-xl font-extrabold text-white">
                {ar ? 'موسيقاك على ذوقك' : 'Your listening taste'}
              </h2>
              <p className="mb-3 mt-1 text-xs leading-5 text-[#8c9da5]">
                {ar
                  ? 'اختار الأنواع الموسيقية اللي بتحبها لتحسين اقتراحاتك.'
                  : 'Choose the genres you like to personalize recommendations.'}
              </p>
              <FavoriteGenresSelector userId={user.id} locale={locale} />
            </>
          ) : (
            <>
              <p className="text-[10px] font-black uppercase tracking-[.17em] text-[#7da9b4]">
                03 / PRIVACY
              </p>
              <h2 className="mt-2 text-xl font-extrabold text-white">
                {ar ? 'الخصوصية والأمان' : 'Privacy & security'}
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#9dacb4]">
                {ar
                  ? 'بياناتك الشخصية وإعدادات حسابك ليها أهمية.'
                  : 'Your personal data and account settings matter.'}
              </p>
              <div className="mt-3 rounded-xl border border-[#36464c] bg-[#131f23] p-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={19} className="text-[#94c3cd]" />
                  <strong className="text-sm">
                    {ar ? 'أمان الحساب' : 'Account security'}
                  </strong>
                </div>
                <p className="mt-2 text-xs leading-6 text-[#a4b3ba]">
                  {ar
                    ? 'راجع إعدادات حسابك وطلبات الأمان من خلال صفحات Oddio الرسمية.'
                    : 'Review account settings and security requests through Oddio’s official pages.'}
                </p>
              </div>
              <p className="mt-4 rounded-xl border border-[#625044] bg-[#2d2622] p-4 text-xs leading-6 text-[#ebc1a7]">
                {ar
                  ? 'حذف الحساب أو بياناته إجراء نهائي. تأكد من طلبك قبل أي خطوة.'
                  : 'Account or data deletion can be permanent. Review your choice carefully.'}
              </p>
              <Link
                href={`/${locale}/settings`}
                className="mt-5 inline-flex items-center gap-2 text-xs font-bold text-[#a3cbd5]"
              >
                <CircleHelp size={15} />
                {ar ? 'إعدادات حسابك' : 'Account settings'}
              </Link>
            </>
          )}
        </section>
      </div>
      <aside className="min-w-0 space-y-4">
        <section className="oddio-ui-surface p-3 sm:p-4">
          <p className="text-[10px] font-black uppercase tracking-[.16em] text-[#79a8b4]">
            QUICK ACCESS
          </p>
          <h2 className="mt-2 text-lg font-extrabold">
            {ar ? 'اختصاراتك' : 'Your shortcuts'}
          </h2>
          <p className="mb-4 mt-1 text-xs text-[#889ba2]">
            {ar ? 'وصل لمساحتك بسهولة.' : 'Go where you need in one click.'}
          </p>
          <div className="space-y-2">
            <Link
              href={`/${locale}/library`}
              className="flex min-h-14 items-center gap-3 rounded-xl border border-[#333e43] bg-[#101719] p-3 text-xs text-[#e0e9ec] transition hover:border-[#477482] hover:bg-[#18272c]"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#222e33] text-[#8eb8c5]">
                <Heart size={18} />
              </span>
              <span className="min-w-0 flex-1 font-bold">
                {ar ? 'موسيقاك المفضلة' : 'Liked music'}
              </span>
              <ArrowUpRight size={15} />
            </Link>
            {user.isArtistManager ? (
              <Link
                href={`/${locale}/studio`}
                className="flex min-h-14 items-center gap-3 rounded-xl border border-[#333e43] bg-[#101719] p-3 text-xs text-[#e0e9ec] transition hover:border-[#477482] hover:bg-[#18272c]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#222e33] text-[#8eb8c5]">
                  <Music2 size={18} />
                </span>
                <span className="min-w-0 flex-1 font-bold">
                  {ar ? 'استوديو الفنان' : 'Artist Studio'}
                </span>
                <ArrowUpRight size={15} />
              </Link>
            ) : null}
            {user.roles.some((role) =>
              ['admin', 'super_admin', 'moderator'].includes(role),
            ) ? (
              <Link
                href={`/${locale}/admin`}
                className="flex min-h-14 items-center gap-3 rounded-xl border border-[#333e43] bg-[#101719] p-3 text-xs text-[#e0e9ec] transition hover:border-[#477482] hover:bg-[#18272c]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#222e33] text-[#8eb8c5]">
                  <ShieldCheck size={18} />
                </span>
                <span className="min-w-0 flex-1 font-bold">
                  {ar ? 'لوحة الإدارة' : 'Admin Console'}
                </span>
                <ArrowUpRight size={15} />
              </Link>
            ) : null}
          </div>
        </section>
        <section className="rounded-[20px] border border-[#2d383c] bg-[#15191c] p-5">
          <p className="text-[10px] font-black tracking-[.16em] text-[#79a8b4]">
            YOUR SOUND
          </p>
          <h3 className="mt-2 text-lg font-extrabold">
            {ar ? 'موسيقاك على ذوقك' : 'Made for your taste'}
          </h3>
          <p className="mt-2 text-xs leading-6 text-[#8e9fa6]">
            {ar
              ? 'اختياراتك المفضلة بتساعد Oddio في اقتراح أغاني تناسبك.'
              : 'Your genre preferences help Oddio recommend music you love.'}
          </p>
          <button
            type="button"
            onClick={() => setTab('listening')}
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#38515a] bg-[#192c33] px-4 text-xs font-bold text-[#b0d6df] hover:bg-[#214451]"
          >
            <SlidersHorizontal size={15} />
            {ar ? 'خصص ذوقك' : 'Customize taste'}
          </button>
        </section>
        <section className="flex items-start gap-3 rounded-xl border border-[#2d383c] bg-[#111719] p-4 text-xs text-[#9eafb7]">
          <CheckCircle2 size={18} className="shrink-0 text-[#82aeba]" />
          <p className="leading-6">
            {ar
              ? 'إعدادات حسابك وموسيقاك كلها متاحة من مكان واحد.'
              : 'Your profile and listening preferences, in one place.'}
          </p>
        </section>
      </aside>
    </div>
  );
}
