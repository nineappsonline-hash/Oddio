'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AudioLines,
  Bell,
  ChevronDown,
  ChevronRight,
  Compass,
  Disc3,
  Heart,
  Home,
  Library,
  Menu,
  Mic2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import type { Locale, SessionUser } from '@ai-music/contracts';
import { Logo } from '@/components/layout/BrandLogo';
import { LogoutButton } from '@/components/layout/LogoutButton';
import { ExperienceSwitcher } from '@/components/layout/ExperienceSwitcher';
import type { ContentLanguagePreference } from '@/lib/content-language';

const groups = [
  {
    en: 'DISCOVER',
    ar: 'اكتشف',
    items: [
      { href: '', en: 'Home', ar: 'الرئيسية', icon: Home },
      { href: '/search', en: 'Search', ar: 'البحث', icon: Search },
      { href: '/discover', en: 'Explore', ar: 'استكشف', icon: Compass },
      { href: '/podcasts', en: 'Podcasts', ar: 'بودكاست', icon: Mic2 },
    ],
  },
  {
    en: 'YOUR MUSIC',
    ar: 'موسيقاك',
    items: [
      { href: '/library', en: 'Your library', ar: 'مكتبتك', icon: Library },
      { href: '/library#liked', en: 'Liked tracks', ar: 'الأغاني المفضلة', icon: Heart },
      { href: '/genres', en: 'Music genres', ar: 'أنواع الموسيقى', icon: Disc3 },
    ],
  },
];

export function AccountSidebar({
  locale,
  user,
}: {
  locale: Locale;
  user: SessionUser | null;
}) {
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const pathname = usePathname();
  useEffect(() => {
    // Keep workspace offset reactive without styled-jsx dynamic globals, which
    // can stall Webpack compilation when this component joins the full shell.
    document.documentElement.style.setProperty('--oddio-account-sidebar-width', compact ? '82px' : '224px');
    return () => {
      document.documentElement.style.removeProperty('--oddio-account-sidebar-width');
    };
  }, [compact]);
  const ar = locale === 'ar';
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  const content = (
    <>
      <div className="flex min-h-[76px] items-center justify-between gap-2 border-b border-white/[.07] px-4">
        <Link
          href={`/${locale}`}
          className="flex min-w-0 items-center"
          aria-label="Oddio"
        >
          <Logo locale={locale} />
        </Link>
        <button
          type="button"
          aria-label={ar ? 'إغلاق القائمة' : 'Close menu'}
          onClick={() => setOpen(false)}
          className="rounded-lg p-2 text-[#a3afb4] lg:hidden"
        >
          <X size={18} />
        </button>
        <button
          type="button"
          title={ar ? 'تصغير القائمة' : 'Collapse sidebar'}
          aria-label={ar ? 'تصغير القائمة' : 'Collapse sidebar'}
          onClick={() => setCompact((v) => !v)}
          className="hidden rounded-lg p-2 text-[#7f8e95] hover:bg-white/5 lg:block"
        >
          {compact ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>
      <nav
        aria-label={ar ? 'التنقل الرئيسي' : 'Main navigation'}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-5"
      >
        {groups.map((group) => (
          <section key={group.en}>
            <h2 className="mb-2 px-3 text-[9px] font-black tracking-[.15em] text-[#718087]">
              {ar ? group.ar : group.en}
            </h2>
            <div className="space-y-1">
              {group.items.map((item, index) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.en + index}
                    href={`/${locale}${item.href}`}
                    title={ar ? item.ar : item.en}
                    className="flex min-h-10 items-center gap-3 rounded-xl border border-transparent px-3 text-xs font-semibold text-[#a0adb4] transition hover:border-[#344146] hover:bg-[#1b2428] hover:text-white"
                  >
                    <Icon size={18} className="shrink-0 text-[#83969e]" />
                    {!compact ? <span>{ar ? item.ar : item.en}</span> : null}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
        {user?.isArtistManager ||
        user?.roles.some((role) =>
          ['admin', 'super_admin', 'moderator'].includes(role),
        ) ? (
          <section>
            <h2 className="mb-2 px-3 text-[9px] font-black tracking-[.15em] text-[#718087]">
              {ar ? 'مساحات العمل' : 'WORKSPACES'}
            </h2>
            {user?.isArtistManager ? (
              <Link
                href={`/${locale}/studio`}
                className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-xs font-semibold text-[#a8bac1] hover:bg-[#1c2d34]"
              >
                <AudioLines size={18} className="text-[#85aebc]" />
                {!compact ? (ar ? 'استوديو الفنان' : 'Artist Studio') : null}
              </Link>
            ) : null}
            {user?.roles.some((role) =>
              ['admin', 'super_admin', 'moderator'].includes(role),
            ) ? (
              <Link
                href={`/${locale}/admin`}
                className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-xs font-semibold text-[#a8bac1] hover:bg-[#1c2d34]"
              >
                <ShieldCheck size={18} className="text-[#85aebc]" />
                {!compact ? (ar ? 'لوحة الإدارة' : 'Admin Console') : null}
              </Link>
            ) : null}
          </section>
        ) : null}
      </nav>
      {user ? (
        <Link
          href={`/${locale}/settings`}
          aria-current="page"
          className="mx-3 mb-4 flex min-h-14 items-center gap-3 rounded-xl border border-[#37515a] bg-[#16272d] p-2.5 text-white"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#234b59] text-sm font-black">
            {user.displayName.slice(0, 1)}
          </span>
          {!compact ? (
            <span className="min-w-0 flex-1">
              <strong dir="auto" className="block truncate text-xs">
                {user.displayName}
              </strong>
              <small className="mt-1 block text-[10px] text-[#8ea9b2]">
                {ar ? 'حسابي' : 'My account'}
              </small>
            </span>
          ) : null}
          {!compact ? <ChevronRight size={15} className="text-[#88a2ab]" /> : null}
        </Link>
      ) : null}
      {user ? (
        <div className="mx-3 mb-4 rounded-xl border border-[#29363c] bg-[#12191d] p-1">
          <LogoutButton variant="account-menu" />
        </div>
      ) : null}
    </>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ar ? 'فتح القائمة' : 'Open navigation'}
        className="ac-mobile-menu fixed start-3 top-3 z-[65] grid h-10 w-10 place-items-center rounded-xl border border-[#344249] bg-[#161c20] text-white lg:hidden"
      >
        <Menu size={19} />
      </button>
      <aside
        className={`ac-sidebar fixed inset-y-0 start-0 z-[52] hidden flex-col overflow-hidden border-e border-[#293136] bg-[#0e1113] lg:flex ${compact ? 'w-[82px]' : 'w-[224px]'}`}
      >
        {content}
      </aside>
      {open ? (
        <div
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm lg:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={ar ? 'القائمة' : 'Navigation'}
            className="absolute inset-y-0 start-0 flex w-[min(310px,88vw)] flex-col overflow-hidden border-e border-[#35454d] bg-[#0e1113]"
          >
            {content}
          </aside>
        </div>
      ) : null}
      
    </>
  );
}

export function AccountHeader({
  locale,
  user,
  contentLanguage,
  workspace = 'account',
}: {
  locale: Locale;
  user: SessionUser | null;
  contentLanguage: ContentLanguagePreference;
  workspace?: 'account' | 'admin' | 'studio';
}) {
  const ar = locale === 'ar';
  const [expanded, setExpanded] = useState(false);
  return (
    <header className="ac-live-header relative z-40 flex min-h-[68px] items-center justify-between gap-3 border-b border-[#262f33] bg-[#0d1012]/95 px-4 ps-16 backdrop-blur-lg sm:px-7 lg:ps-7">
      <div className="hidden items-center gap-2 text-[11px] text-[#85939a] sm:flex">
        <Link href={`/${locale}`} className="hover:text-white">
          Oddio
        </Link>
        <ChevronRight size={14} />
        <strong className="text-[#e3eaed]">
          {workspace === 'admin'
            ? ar
              ? 'لوحة إدارة Oddio'
              : 'Admin Console'
            : workspace === 'studio'
              ? ar
                ? 'استوديو الفنان'
                : 'Artist Studio'
              : ar
                ? 'مركز الحساب'
                : 'Account center'}
        </strong>
      </div>
      <strong className="text-sm font-bold text-white sm:hidden">
        {workspace === 'admin'
          ? ar
            ? 'لوحة الإدارة'
            : 'Admin Console'
          : workspace === 'studio'
            ? ar
              ? 'استوديو الفنان'
              : 'Artist Studio'
            : ar
              ? 'مركز الحساب'
              : 'Account center'}
      </strong>
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <form
          action={`/${locale}/search`}
          role="search"
          className="hidden h-10 items-center gap-2 rounded-xl border border-[#303a40] bg-[#151b1f] px-3 md:flex"
        >
          <Search size={16} className="text-[#869ca4]" />
          <input
            name="q"
            type="search"
            aria-label={ar ? 'بحث' : 'Search Oddio'}
            placeholder={ar ? 'ابحث في Oddio...' : 'Search Oddio...'}
            className="w-[110px] bg-transparent text-xs text-white outline-none placeholder:text-[#71858f] xl:w-[210px]"
          />
        </form>
        <div className="hidden sm:block">
          <ExperienceSwitcher contentLanguage={contentLanguage} />
        </div>
        <Link
          href={`/${locale}/notifications`}
          aria-label={ar ? 'الإشعارات' : 'Notifications'}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#303b40] bg-[#171d20] text-[#b7c5cb] hover:border-[#477785]"
        >
          <Bell size={18} />
        </Link>
        {user ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="flex h-10 items-center gap-2 rounded-xl border border-[#3a4e56] bg-[#1a2226] ps-1.5 pe-2.5"
            >
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#245367] text-xs font-bold text-white">
                {user.displayName.slice(0, 1)}
              </span>
              <span
                dir="auto"
                className="hidden max-w-28 truncate text-xs font-bold text-[#f0f5f6] sm:inline"
              >
                {user.displayName}
              </span>
              <ChevronDown size={14} className="text-[#92a9b2]" />
            </button>
            {expanded ? (
              <div className="absolute end-0 top-12 z-50 w-48 rounded-xl border border-[#35474e] bg-[#171d21] p-2 shadow-2xl">
                <Link
                  onClick={() => setExpanded(false)}
                  href={`/${locale}/settings`}
                  className="flex items-center gap-2 rounded-lg p-3 text-xs text-white hover:bg-[#23343b]"
                >
                  <UserRound size={16} />
                  {ar ? 'حسابي' : 'My account'}
                </Link>
                <Link
                  onClick={() => setExpanded(false)}
                  href={`/${locale}/library`}
                  className="flex items-center gap-2 rounded-lg p-3 text-xs text-white hover:bg-[#23343b]"
                >
                  <Library size={16} />
                  {ar ? 'مكتبتي' : 'Your library'}
                </Link>
                <div className="my-1 border-t border-[#36434a]" />
                <LogoutButton variant="account-menu" />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
