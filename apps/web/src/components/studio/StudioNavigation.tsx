'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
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
  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);
  const nav = (
    <nav
      className="studio-charcoal-nav"
      aria-label={ar ? 'أقسام استوديو الفنان' : 'Artist Studio navigation'}
    >
      <p className="studio-charcoal-nav-label">
        {ar ? 'مساحة الفنان' : 'ARTIST WORKSPACE'}
      </p>
      {sections
        .flatMap((group) => group.items)
        .map((item) => {
          const href = `/${locale}${item.href}`;
          const active =
            pathname === href ||
            (item.id !== 'overview' &&
              item.id !== 'tracks' &&
              item.id !== 'artists' &&
              pathname.startsWith(href + '/'));
          const Icon = item.icon;
          return (
            <Link
              href={href}
              key={item.id}
              aria-current={active ? 'page' : undefined}
              className={`studio-charcoal-nav-item ${active ? 'is-active' : ''}`}
            >
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
              <span>{ar ? item.ar : item.en}</span>
            </Link>
          );
        })}
    </nav>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-expanded={mobileOpen}
        className="studio-charcoal-mobile-toggle lg:hidden"
      >
        <Menu size={19} aria-hidden="true" />
        {ar ? 'أقسام الاستوديو' : 'Studio menu'}
      </button>
      <aside className="studio-charcoal-sidebar hidden lg:block">{nav}</aside>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-[300] bg-black/80 lg:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMobileOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={ar ? 'قائمة الاستوديو' : 'Studio menu'}
            className="absolute inset-y-0 start-0 w-[min(310px,90vw)] overflow-y-auto border-e border-[#393951] bg-[#202035] p-4 shadow-2xl"
          >
            <button
              type="button"
              className="mb-5 flex min-h-11 w-full justify-end"
              onClick={() => setMobileOpen(false)}
              aria-label={ar ? 'إغلاق' : 'Close'}
            >
              <X size={21} />
            </button>
            {nav}
          </aside>
        </div>
      ) : null}
    </>
  );
}
