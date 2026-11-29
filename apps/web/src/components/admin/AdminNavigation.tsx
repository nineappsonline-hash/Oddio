'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileMusic,
  Flag,
  Headphones,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Mic2,
  Music2,
  Search,
  ShieldAlert,
  ShieldCheck,
  ScrollText,
  Star,
  UserCheck,
  UsersRound,
  X,
} from 'lucide-react';
import type { Locale, StaffRole } from '@ai-music/contracts';

type Item = {
  href: string;
  en: string;
  ar: string;
  icon: typeof LayoutDashboard;
  roles?: StaffRole[];
};
type Group = { en: string; ar: string; items: Item[] };
const managerRoles: StaffRole[] = ['admin', 'super_admin'];
const groups: Group[] = [
  {
    en: 'WORKSPACE',
    ar: 'مساحة العمل',
    items: [
      { href: '', en: 'Overview', ar: 'نظرة عامة', icon: LayoutDashboard },
      { href: '/search', en: 'Global search', ar: 'البحث الشامل', icon: Search },
    ],
  },
  {
    en: 'CONTENT & REVIEWS',
    ar: 'المحتوى والمراجعات',
    items: [
      { href: '/review', en: 'Track reviews', ar: 'مراجعة الأغاني', icon: Music2 },
      {
        href: '/podcasts',
        en: 'Podcast reviews',
        ar: 'مراجعة البودكاست',
        icon: Mic2,
        roles: managerRoles,
      },
      {
        href: '/applications',
        en: 'Artist applications',
        ar: 'طلبات الفنانين',
        icon: UserCheck,
        roles: managerRoles,
      },
      {
        href: '/track-changes',
        en: 'Lyrics & artwork',
        ar: 'الكلمات والأغلفة',
        icon: FileMusic,
      },
      {
        href: '/featured',
        en: 'Featured content',
        ar: 'المحتوى المميز',
        icon: Star,
        roles: managerRoles,
      },
    ],
  },
  {
    en: 'TRUST & SAFETY',
    ar: 'الثقة والسلامة',
    items: [
      { href: '/reports', en: 'User reports', ar: 'البلاغات', icon: Flag },
      {
        href: '/appeals',
        en: 'Artist appeals',
        ar: 'اعتراضات الفنانين',
        icon: ShieldAlert,
      },
      {
        href: '/comments',
        en: 'Comment moderation',
        ar: 'مراجعة التعليقات',
        icon: MessageSquare,
      },
      {
        href: '/verification',
        en: 'Verification requests',
        ar: 'طلبات التوثيق',
        icon: ShieldCheck,
        roles: managerRoles,
      },
    ],
  },
  {
    en: 'MANAGEMENT',
    ar: 'الإدارة',
    items: [
      {
        href: '/users',
        en: 'Registered users',
        ar: 'المستخدمون المسجلون',
        icon: UsersRound,
        roles: managerRoles,
      },
    ],
  },
  {
    en: 'INSIGHTS',
    ar: 'التحليلات',
    items: [
      {
        href: '/analytics',
        en: 'Platform analytics',
        ar: 'تحليلات المنصة',
        icon: ChartNoAxesCombined,
        roles: managerRoles,
      },
      {
        href: '/analytics/listening',
        en: 'Listening trends',
        ar: 'اتجاهات الاستماع',
        icon: Headphones,
        roles: managerRoles,
      },
      {
        href: '/analytics/performance',
        en: 'Performance analytics',
        ar: 'تحليلات الأداء',
        icon: BarChart3,
        roles: managerRoles,
      },
    ],
  },
  {
    en: 'SYSTEM',
    ar: 'النظام',
    items: [
      {
        href: '/system-health',
        en: 'System health',
        ar: 'حالة النظام',
        icon: Activity,
        roles: managerRoles,
      },
      {
        href: '/audit',
        en: 'Activity center',
        ar: 'مركز النشاط',
        icon: ScrollText,
        roles: managerRoles,
      },
    ],
  },
];

export function AdminNavigation({
  locale,
  roles,
}: {
  locale: Locale;
  roles: StaffRole[];
}) {
  const pathname = usePathname();
  const base = `/${locale}/admin`;
  const ar = locale === 'ar';
  const [query, setQuery] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const visible = useMemo(
    () =>
      groups
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) =>
              (!item.roles || item.roles.some((role) => roles.includes(role))) &&
              (!query ||
                [item.en, item.ar, group.en, group.ar]
                  .join(' ')
                  .toLowerCase()
                  .includes(query.toLowerCase())),
          ),
        }))
        .filter((group) => group.items.length),
    [roles, query],
  );
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [mobileOpen]);
  const navContent = (
    <>
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-[#303d42] bg-[#171e22] px-3 py-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#164b5c] text-[#a8deec]">
          <ShieldCheck size={18} />
        </span>
        <span className="min-w-0">
          <strong className="block text-xs font-extrabold text-white">
            {ar ? 'لوحة الإدارة' : 'Admin Console'}
          </strong>
          <span className="mt-1 block text-[10px] tracking-wider text-[#8dbbc8]">
            {ar ? 'إدارة المنصة' : 'PLATFORM OPERATIONS'}
          </span>
        </span>
      </div>
      <label className="mb-5 flex h-10 items-center gap-2 rounded-xl border border-[#313e43] bg-[#101518] px-3 text-[#93bac8] focus-within:border-[#6da8b9]">
        <Search size={16} />
        <span className="sr-only">
          {ar ? 'ابحث في أقسام الإدارة' : 'Search admin sections'}
        </span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ar ? 'ابحث عن قسم...' : 'Find a section...'}
          className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-[#7995a1]"
        />
        {query ? (
          <button
            onClick={() => setQuery('')}
            type="button"
            aria-label={ar ? 'مسح البحث' : 'Clear search'}
          >
            <X size={14} />
          </button>
        ) : (
          <span className="rounded border border-[#34434a] px-1.5 py-0.5 text-[9px]">
            ⌕
          </span>
        )}
      </label>
      <nav
        aria-label={ar ? 'التنقل في لوحة الإدارة' : 'Admin navigation'}
        className="space-y-4"
      >
        {visible.map((group) => (
          <section key={group.en}>
            <button
              type="button"
              onClick={() =>
                setCollapsed((prev) =>
                  prev.includes(group.en)
                    ? prev.filter((v) => v !== group.en)
                    : [...prev, group.en],
                )
              }
              className="mb-1 flex w-full items-center justify-between px-2 py-1.5 text-start text-[10px] font-extrabold tracking-[0.14em] text-[#86969c] hover:text-[#b5d9e4]"
            >
              <span>{ar ? group.ar : group.en}</span>
              <ChevronDown
                size={13}
                className={collapsed.includes(group.en) ? '-rotate-90' : ''}
              />
            </button>
            {!collapsed.includes(group.en) ? (
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const href = base + item.href;
                  const active =
                    pathname === href ||
                    (item.href !== '' && pathname.startsWith(href + '/'));
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex min-h-10 items-center gap-3 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8dccda] ${active ? 'border-[#2e5967] bg-[linear-gradient(100deg,#173841,#151f24)] text-[#e7faff]' : 'border-transparent text-[#a2b9c3] hover:border-[#33434a] hover:bg-[#1b2429] hover:text-white'}`}
                    >
                      <Icon
                        size={17}
                        className={active ? 'text-[#9cddec]' : 'text-[#83a5b1]'}
                        strokeWidth={1.8}
                      />
                      <span className="min-w-0 flex-1">{ar ? item.ar : item.en}</span>
                      {active ? (
                        <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[#84d2e4]" />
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
        {visible.length === 0 ? (
          <p className="px-3 py-5 text-xs text-[#9cafb8]">
            {ar ? 'لا توجد أقسام مطابقة' : 'No matching sections'}
          </p>
        ) : null}
      </nav>
      <div className="mt-6 rounded-xl border border-[#303e44] bg-[#12191d] p-3 text-[10px] text-[#a2bec9]">
        <div className="flex items-center gap-2 font-bold text-[#c8e5ed]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#83c9bc]" />
          {ar ? 'إجراءات حسب الصلاحيات' : 'Role-based access'}
        </div>
        <p className="mt-2 leading-relaxed text-[#819da9]">
          {ar
            ? 'الأقسام المتاحة تظهر حسب صلاحيات حسابك.'
            : 'Only sections permitted for your staff role are shown.'}
        </p>
      </div>
    </>
  );
  return (
    <>
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex h-11 w-full items-center justify-between rounded-xl border border-[#3a4a50] bg-[#171f23] px-4 text-sm font-bold text-white"
        >
          <span className="flex items-center gap-2">
            <Menu size={17} />
            {ar ? 'أقسام الإدارة' : 'Admin sections'}
          </span>
          <ChevronDown size={17} />
        </button>
      </div>
      <aside className="hidden max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-[22px] border border-[#303a40] bg-[#101416] p-3 shadow-[0_20px_60px_rgba(0,0,0,.15)] lg:block">
        {navContent}
      </aside>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-[300] bg-black/75 backdrop-blur-sm lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={ar ? 'أقسام الإدارة' : 'Admin sections'}
            className="absolute inset-y-0 start-0 w-[min(325px,90vw)] overflow-y-auto border-e border-[#33474f] bg-[#111619] p-4 shadow-2xl"
          >
            <div className="mb-4 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label={ar ? 'إغلاق' : 'Close'}
                className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white"
              >
                <X size={18} />
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
