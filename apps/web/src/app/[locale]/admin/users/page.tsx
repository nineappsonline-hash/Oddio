import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CalendarDays, CheckCircle2, Clock3, UsersRound, Search, Music2, ShieldCheck } from 'lucide-react';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { getRegisteredUsers, type RegisteredUser } from '@/lib/data/admin-registered-users';
import { demoMode } from '@/lib/env';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { AdminQuotaForm, AdminRoleForm } from '@/components/admin/AdminActions';

const PAGE_SIZE = 40;
const roleLabels = {
  listener: { en: 'Listener', ar: 'مستمع' },
  artist: { en: 'Artist', ar: 'فنان' },
  moderator: { en: 'Moderator', ar: 'مشرف' },
  admin: { en: 'Admin', ar: 'مدير' },
  super_admin: { en: 'Super admin', ar: 'مدير رئيسي' },
} as const;

function primaryRole(row: RegisteredUser): keyof typeof roleLabels {
  if (row.roles.includes('super_admin')) return 'super_admin';
  if (row.roles.includes('admin')) return 'admin';
  if (row.roles.includes('moderator')) return 'moderator';
  if (row.isArtist) return 'artist';
  return 'listener';
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const safeLocale: Locale = isLocale(locale) ? locale : 'en';
  const t = createTranslator(safeLocale);
  return buildMetadata({
    locale: safeLocale,
    title: t('admin.users'),
    description: t('admin.subtitle'),
    path: '/admin/users',
    noindex: true,
  });
}

export default async function AdminUsersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; role?: string; page?: string; sort?: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const ar = locale === 'ar';
  const filters = await searchParams;
  const admin = await getSessionUser();
  if (!admin) redirect(`/${locale}/login`);
  if (!admin.roles.some((role) => role === 'admin' || role === 'super_admin')) {
    redirect(`/${locale}`);
  }
  // Authentication/authorization occurs before any service-role user listing.
  const db = demoMode ? readDb() : await loadDbFromSupabase();
  const registered = await getRegisteredUsers(db, demoMode);
  const superAdmin = admin.roles.includes('super_admin');
  const query = (filters.q ?? '').trim().slice(0, 120).toLocaleLowerCase();
  const validRoles = ['all', 'listener', 'artist', 'moderator', 'admin', 'super_admin'];
  const role = validRoles.includes(filters.role ?? '') ? filters.role! : 'all';
  const sort = filters.sort === 'oldest' ? 'oldest' : 'newest';
  const filtered = registered.filter((row) =>
    (role === 'all' || primaryRole(row) === role) &&
    (!query || [row.displayName, row.handle, row.email, row.id].some((value) =>
      value.toLocaleLowerCase().includes(query))),
  ).sort((a, b) =>
    sort === 'oldest'
      ? a.createdAt.localeCompare(b.createdAt)
      : b.createdAt.localeCompare(a.createdAt),
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = /^\d+$/.test(filters.page ?? '') ? Number(filters.page) : 1;
  const currentPage = Math.min(totalPages, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const pageUsers = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const urlFor = (page: number) => {
    const p = new URLSearchParams();
    if (query) p.set('q', filters.q?.trim().slice(0, 120) ?? '');
    if (role !== 'all') p.set('role', role);
    if (sort !== 'newest') p.set('sort', sort);
    p.set('page', String(page));
    return `/${locale}/admin/users?${p.toString()}`;
  };
  const countArtists = registered.filter((row) => row.isArtist).length;
  const countStaff = registered.filter((row) => row.roles.length > 0).length;
  const formatDate = (value: string | null) => {
    if (!value || Number.isNaN(Date.parse(value))) return ar ? 'غير متاح' : 'Not available';
    return new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
    }).format(new Date(value));
  };

  return (
    <div className="admin-workspace space-y-3">
      <header className="oddio-ui-surface flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
        <div className="flex items-center gap-3">
          <span className="oddio-ui-icon"><UsersRound size={21} /></span>
          <div>
            <h2 className="text-xl font-extrabold text-white sm:text-2xl">
              {ar ? 'المستخدمون المسجلون' : 'Registered users'}
            </h2>
            <p className="mt-1 text-xs text-[#9cb5be]">
              {ar
                ? 'جميع الحسابات المسجلة على Oddio — بيانات من Supabase Auth عند فتح الصفحة.'
                : 'All Oddio signups — loaded from Supabase Auth when the page opens.'}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-[#315763] bg-[#132e38] px-3 py-1.5 text-xs text-[#aedce8]">
          {ar ? 'للإدارة فقط' : 'Admin only'}
        </span>
      </header>

      <section aria-label={ar ? 'ملخص الحسابات' : 'Account overview'} className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          { label: ar ? 'إجمالي المسجلين' : 'Total registered', count: registered.length, icon: <UsersRound size={18}/> },
          { label: ar ? 'المستمعون' : 'Listeners', count: registered.filter((row) => primaryRole(row) === 'listener').length, icon: <CheckCircle2 size={18}/> },
          { label: ar ? 'حسابات الفنانين' : 'Artist accounts', count: countArtists, icon: <Music2 size={18}/> },
          { label: ar ? 'حسابات الإدارة' : 'Staff accounts', count: countStaff, icon: <ShieldCheck size={18}/> },
        ].map((item) => (
          <div key={item.label} className="oddio-ui-stat flex items-center gap-3">
            <span className="oddio-ui-icon">{item.icon}</span>
            <div><strong className="block text-xl tabular-nums text-white">{item.count.toLocaleString(ar ? 'ar-EG' : 'en-US')}</strong>
              <span className="text-[11px] text-[#a9bfca]">{item.label}</span></div>
          </div>
        ))}
      </section>

      <form method="get" className="oddio-ui-toolbar">
        <label className="flex min-w-[190px] flex-1 items-center gap-2 rounded-lg border border-[#35515b] bg-[#0b161b] px-3 text-[#9abcc8]">
          <Search size={17} />
          <span className="sr-only">{ar ? 'ابحث عن مستخدم' : 'Search users'}</span>
          <input type="search" name="q" defaultValue={filters.q ?? ''} maxLength={120}
            placeholder={ar ? 'اسم، إيميل، اسم مستخدم...' : 'Name, email, username...'}
            className="h-10 min-w-0 w-full bg-transparent text-sm text-white outline-none placeholder:text-[#7895a0]" />
        </label>
        <label className="sr-only" htmlFor="registered-role">{ar ? 'نوع الحساب' : 'Account type'}</label>
        <select id="registered-role" name="role" defaultValue={role} className="h-10 rounded-lg border border-[#35515b] bg-[#0b161b] px-3 text-xs text-white">
          <option value="all">{ar ? 'كل الحسابات' : 'All accounts'}</option>
          {Object.entries(roleLabels).map(([value, label]) => (
            <option key={value} value={value}>{label[locale]}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="registered-sort">{ar ? 'الترتيب' : 'Sort by'}</label>
        <select id="registered-sort" name="sort" defaultValue={sort} className="h-10 rounded-lg border border-[#35515b] bg-[#0b161b] px-3 text-xs text-white">
          <option value="newest">{ar ? 'الأحدث أولًا' : 'Newest first'}</option>
          <option value="oldest">{ar ? 'الأقدم أولًا' : 'Oldest first'}</option>
        </select>
        <button type="submit" className="oddio-ui-action">{ar ? 'تطبيق' : 'Apply'}</button>
        {(query || role !== 'all' || sort !== 'newest') ? (
          <Link href={`/${locale}/admin/users`} className="inline-flex h-10 items-center px-2 text-xs text-[#adcfdb] hover:text-white">
            {ar ? 'مسح الفلاتر' : 'Reset'}
          </Link>
        ) : null}
      </form>

      <div className="flex items-center justify-between gap-3 px-1 text-xs text-[#9cb5be]">
        <span>{ar ? 'النتائج' : 'Showing'}: <strong className="text-white">{filtered.length}</strong> / {registered.length}</span>
        <span>{ar ? 'صفحة' : 'Page'} {currentPage} / {totalPages}</span>
      </div>

      <section aria-label={ar ? 'قائمة الحسابات' : 'Registered accounts'} className="oddio-ui-surface overflow-hidden">
        {pageUsers.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#a9bfca]">{ar ? 'لا توجد حسابات مطابقة للبحث.' : 'No matching accounts.'}</p>
        ) : (
          <div className="divide-y divide-[#2b4149]">
            {pageUsers.map((row) => {
              const badge = primaryRole(row);
              const quota = db.quotaLimits.find((entry) => entry.ownerId === row.id);
              return (
                <div key={row.id} className="px-3 py-2.5 hover:bg-[#12262e] sm:px-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#386273] bg-[#183541] text-sm font-black text-[#b1e4ed]">
                      {(row.displayName || row.email || '?').trim().slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-[170px] flex-[2_1_240px]">
                      <p dir="auto" className="truncate text-sm font-bold text-white">{row.displayName}</p>
                      <p dir="auto" className="truncate text-[11px] text-[#a3b9c3]">
                        {row.email || (ar ? 'البريد غير متاح' : 'Email unavailable')}
                        {row.handle ? ` · @${row.handle}` : ''}
                      </p>
                    </div>
                    <span className="rounded-full border border-[#366171] bg-[#14313a] px-2.5 py-1 text-[11px] font-semibold text-[#b1dce6]">
                      {roleLabels[badge][locale]}
                    </span>
                    <div className="min-w-[125px] text-xs text-[#a9bdc6]">
                      <span className="flex items-center gap-1.5"><CalendarDays size={13}/>{ar ? 'انضم:' : 'Joined:'} {formatDate(row.createdAt)}</span>
                      <span className="mt-1 flex items-center gap-1.5 text-[11px] text-[#829daa]"><Clock3 size={12}/>{ar ? 'آخر دخول:' : 'Last login:'} {formatDate(row.lastSignInAt)}</span>
                    </div>
                    <details className="group basis-full sm:basis-auto sm:ms-auto">
                      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-center rounded-lg border border-[#355762] px-3 text-xs font-bold text-[#b9deea] hover:bg-[#193842] [&::-webkit-details-marker]:hidden">
                        {ar ? 'التفاصيل والإدارة' : 'Details & manage'} <span className="ms-2 group-open:rotate-180">⌄</span>
                      </summary>
                      <div className="mt-2 w-full rounded-lg border border-[#2c4f5b] bg-[#0b1c23] p-3 sm:min-w-[300px]">
                        <p className="mb-2 break-all text-[11px] text-[#94acb6]">ID: {row.id}</p>
                        <p className="mb-3 text-xs text-[#b1c6d0]">
                          {ar ? 'تأكيد الإيميل:' : 'Email verified:'} {row.emailConfirmed ? '✓' : (ar ? 'غير مؤكد أو غير متاح' : 'No / unavailable')}
                          {!row.hasProfile ? (ar ? ' · الملف الشخصي غير مكتمل' : ' · Profile missing') : ''}
                        </p>
                        {row.hasProfile ? (
                          <div className="space-y-3">
                            <div>
                              <p className="mb-1 text-[10px] font-bold text-[#a0b8c4]">{ar ? 'صلاحيات الإدارة' : 'Staff permissions'}</p>
                              {superAdmin ? <AdminRoleForm userId={row.id} currentRole={row.roles[0] ?? null} /> :
                                <p className="text-xs text-[#829daa]">{ar ? 'السوبر أدمن فقط يمكنه تغيير الصلاحيات.' : 'Only super admins can change roles.'}</p>}
                            </div>
                            <div>
                              <p className="mb-1 text-[10px] font-bold text-[#a0b8c4]">{ar ? 'حصة رفع الأغاني' : 'Upload quota'}</p>
                              <AdminQuotaForm userId={row.id} currentLimit={quota?.dailyLimit ?? 5} />
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-amber-300">{ar ? 'يجب إنشاء الملف الشخصي قبل إدارة صلاحيات هذا الحساب.' : 'Profile must be created before managing this account.'}</p>
                        )}
                      </div>
                    </details>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {totalPages > 1 && (
        <nav aria-label={ar ? 'صفحات المستخدمين' : 'User directory pages'} className="flex items-center justify-between">
          {currentPage > 1 ? (
            <Link href={urlFor(currentPage - 1)} className="oddio-ui-action">{ar ? 'السابق' : 'Previous'}</Link>
          ) : <span />}
          <span className="text-xs text-[#9cb5be]">{currentPage} / {totalPages}</span>
          {currentPage < totalPages ? (
            <Link href={urlFor(currentPage + 1)} className="oddio-ui-action">{ar ? 'التالي' : 'Next'}</Link>
          ) : <span />}
        </nav>
      )}
      <p className="text-[11px] text-[#8caab6]">
        {ar
          ? 'القائمة تعرض الحسابات المسجلة، وليس الزوار غير المسجلين. آخر دخول لا يساوي حالة الاتصال الآن.'
          : 'This lists registered accounts, not anonymous visitors. Last login is not live online status.'}
      </p>
    </div>
  );
}
