'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Music2,
  Disc3,
  Mic2,
  BarChart3,
  TrendingUp,
  UserRound,
  ShieldCheck,
  UploadCloud,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  Search,
  PenSquare,
} from 'lucide-react';
import type { Locale } from '@ai-music/contracts';

type NavigationItem = {
  id: string;
  href: string;
  en: string;
  ar: string;
  icon: typeof Music2;
};
const sections: { en: string; ar: string; items: NavigationItem[] }[] = [
  {
    en: 'WORKSPACE',
    ar: 'مساحة العمل',
    items: [
      {
        id: 'overview',
        href: '/studio',
        en: 'Overview',
        ar: 'نظرة عامة',
        icon: LayoutDashboard,
      },
      {
        id: 'insights',
        href: '/studio/insights',
        en: 'Artist insights',
        ar: 'تحليلات الفنان',
        icon: TrendingUp,
      },
    ],
  },
  {
    en: 'YOUR CONTENT',
    ar: 'محتواك الفني',
    items: [
      {
        id: 'tracks',
        href: '/studio/tracks',
        en: 'Your tracks',
        ar: 'أغانيك',
        icon: Music2,
      },
      {
        id: 'upload',
        href: '/studio/tracks/new',
        en: 'Upload a track',
        ar: 'رفع أغنية',
        icon: UploadCloud,
      },
      {
        id: 'albums',
        href: '/studio/albums',
        en: 'Albums & releases',
        ar: 'الألبومات والإصدارات',
        icon: Disc3,
      },
      {
        id: 'podcasts',
        href: '/podcasts/manage',
        en: 'Podcast series',
        ar: 'سلاسل البودكاست',
        icon: Mic2,
      },
    ],
  },
  {
    en: 'ARTIST IDENTITY',
    ar: 'الهوية الفنية',
    items: [
      {
        id: 'artists',
        href: '/studio/artists',
        en: 'Artist profiles',
        ar: 'ملفات الفنانين',
        icon: UserRound,
      },
      {
        id: 'new-artist',
        href: '/studio/artists/new',
        en: 'Add artist profile',
        ar: 'إضافة فنان',
        icon: PenSquare,
      },
      {
        id: 'verification',
        href: '/studio/verification',
        en: 'Verification',
        ar: 'التوثيق',
        icon: ShieldCheck,
      },
    ],
  },
  {
    en: 'PERFORMANCE',
    ar: 'الأداء',
    items: [
      {
        id: 'analytics',
        href: '/studio/analytics',
        en: 'Catalog performance',
        ar: 'أداء المحتوى',
        icon: BarChart3,
      },
    ],
  },
];
export function StudioNavigation({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const ar = locale === 'ar';
  const [mobileOpen, setMobileOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);
  const visible = useMemo(
    () =>
      sections
        .map((group) => ({
          ...group,
          items: group.items.filter((item) =>
            (item.en + ' ' + item.ar + ' ' + group.en + ' ' + group.ar)
              .toLocaleLowerCase()
              .includes(filter.toLocaleLowerCase()),
          ),
        }))
        .filter((group) => group.items.length),
    [filter],
  );
  const nav = (
    <>
      <Link
        href={`/${locale}`}
        aria-label="Oddio"
        className="mb-4 flex items-center rounded-xl border border-[#303e44] bg-[#12191c] px-3 py-2"
      >
        <Image
          src="/oddio-gradient-play-logo.png"
          alt="Oddio"
          width={140}
          height={47}
          className="h-10 w-auto max-w-full object-contain object-left"
        />
      </Link>
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-[#35474e] bg-[#19242a] px-3 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#164b5c] text-[#b9e8f4]">
          <Music2 size={18} />
        </span>
        <div className="min-w-0">
          <strong className="block text-xs font-extrabold text-white">
            {ar ? 'استوديو الفنان' : 'Artist Studio'}
          </strong>
          <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.14em] text-[#8dbdcb]">
            {ar ? 'مساحة المبدعين' : 'CREATOR WORKSPACE'}
          </span>
        </div>
      </div>
      <label className="mb-5 flex h-10 items-center gap-2 rounded-xl border border-[#344149] bg-[#10171b] px-3 text-[#88b8c6] focus-within:border-[#78baca]">
        <Search size={15} />
        <span className="sr-only">{ar ? 'ابحث عن قسم' : 'Find a studio section'}</span>
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          type="search"
          placeholder={ar ? 'ابحث عن قسم...' : 'Find a section...'}
          className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-[#7b9aa6]"
        />
        {filter ? (
          <button
            type="button"
            onClick={() => setFilter('')}
            aria-label={ar ? 'مسح البحث' : 'Clear search'}
          >
            <X size={14} />
          </button>
        ) : null}
      </label>
      <nav
        aria-label={ar ? 'أقسام استوديو الفنان' : 'Artist studio sections'}
        className="space-y-4"
      >
        {visible.map((group) => (
          <section key={group.en}>
            <button
              type="button"
              aria-expanded={!closedGroups.includes(group.en)}
              onClick={() =>
                setClosedGroups((old) =>
                  old.includes(group.en)
                    ? old.filter((k) => k !== group.en)
                    : [...old, group.en],
                )
              }
              className="mb-1 flex w-full items-center justify-between px-2 py-1.5 text-start text-[10px] font-black tracking-[.13em] text-[#7d9da9] hover:text-[#b3d7e1]"
            >
              <span>{ar ? group.ar : group.en}</span>
              <ChevronDown
                size={13}
                className={closedGroups.includes(group.en) ? '-rotate-90' : ''}
              />
            </button>
            {!closedGroups.includes(group.en) ? (
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const href = `/${locale}${item.href}`;
                  const active =
                    pathname === href ||
                    (pathname.startsWith(href + '/') &&
                      item.id !== 'overview' &&
                      item.id !== 'tracks' &&
                      item.id !== 'artists');
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.id}
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex min-h-10 items-center gap-3 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${active ? 'border-[#356575] bg-[#193540] text-[#e9f9fd]' : 'border-transparent text-[#a2bdc7] hover:border-[#384c55] hover:bg-[#1a262c] hover:text-white'}`}
                    >
                      <Icon
                        size={17}
                        strokeWidth={1.9}
                        className={active ? 'text-[#a0d9e6]' : 'text-[#81aab9]'}
                      />
                      <span className="min-w-0 flex-1">{ar ? item.ar : item.en}</span>
                      {active ? (
                        <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[#8cd2e4]" />
                      ) : (
                        <ChevronRight
                          size={13}
                          className="opacity-0 group-hover:opacity-60"
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </section>
        ))}
        {!visible.length ? (
          <p className="px-3 py-4 text-xs text-[#a2bdc7]">
            {ar ? 'لا توجد أقسام مطابقة' : 'No matching sections'}
          </p>
        ) : null}
      </nav>
      <p className="mt-6 rounded-xl border border-[#303e44] bg-[#151e23] px-3 py-3 text-[10px] leading-relaxed text-[#95b9c6]">
        {ar
          ? 'أدواتك الفنية وإصداراتك وتحليلاتك في مكان واحد.'
          : 'Your music, releases and insights in one place.'}
      </p>
    </>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-expanded={mobileOpen}
        className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#344a53] bg-[#17282f] px-4 text-sm font-bold text-white lg:hidden"
      >
        <span className="flex items-center gap-2">
          <Menu size={18} />
          {ar ? 'أقسام استوديو الفنان' : 'Studio sections'}
        </span>
        <ChevronDown size={17} />
      </button>
      <aside className="hidden max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-[22px] border border-[#303b41] bg-[#111619] p-3 lg:block">
        {nav}
      </aside>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-[300] bg-black/75 backdrop-blur-sm lg:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMobileOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={ar ? 'أقسام الاستوديو' : 'Studio sections'}
            className="absolute inset-y-0 start-0 w-[min(325px,90vw)] overflow-y-auto border-e border-[#334248] bg-[#101416] p-4 shadow-2xl"
          >
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                aria-label={ar ? 'إغلاق' : 'Close'}
                onClick={() => setMobileOpen(false)}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white"
              >
                <X size={18} />
              </button>
            </div>
            {nav}
          </aside>
        </div>
      ) : null}
    </>
  );
}
