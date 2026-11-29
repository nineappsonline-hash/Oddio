import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase, serviceClient } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { getAdminData } from '@/lib/data/queries';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { AdminQuotaForm, AdminRoleForm } from '@/components/admin/AdminActions';

export const dynamic = 'force-dynamic';

type RegisteredUser = {
  id: string;
  displayName: string;
  handle: string;
  email: string;
  roles: ('admin' | 'super_admin' | 'moderator')[];
  createdAt: string;
  lastSignInAt: string | null;
  hasProfile: boolean;
  isArtist: boolean;
};

const PAGE_SIZE = 25;
const staffRole = (role: string): role is RegisteredUser['roles'][number] =>
  role === 'admin' || role === 'super_admin' || role === 'moderator';

function dateLabel(value: string | null, locale: Locale): string {
  if (!value) return locale === 'ar' ? 'لم يسجل الدخول بعد' : 'Never signed in';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
    dateStyle: 'medium',
  }).format(date);
}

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
  searchParams: Promise<{ q?: string; role?: string; page?: string }>;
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

  const db = demoMode ? readDb() : await loadDbFromSupabase();
  const { users: profiles } = getAdminData(db, admin.roles[0]!);
  const isSuperAdmin = admin.roles.includes('super_admin');
  const artistOwners = new Set(db.artists.map((artist) => artist.ownerUserId));
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
  let authUnavailable = false;
  let registered: RegisteredUser[] = profiles.map((profile) => ({
    id: profile.id,
    displayName: profile.displayName || profile.handle,
    handle: profile.handle,
    email: profile.email || '',
    roles: profile.roles.filter(staffRole),
    createdAt: profile.createdAt,
    lastSignInAt: null,
    hasProfile: true,
    isArtist: artistOwners.has(profile.id),
  }));

  if (!demoMode) {
    try {
      // Auth is authoritative for registered accounts: some recently signed-up
      // users may not have a public profile yet. Server-side, admin-only call.
      const authUsers: RegisteredUser[] = [];
      for (let page = 1; ; page += 1) {
        const { data, error } = await serviceClient().auth.admin.listUsers({
          page,
          perPage: 1000,
        });
        if (error) throw error;
        const batch = data.users ?? [];
        for (const account of batch) {
          const profile = profilesById.get(account.id);
          const display = profile?.displayName ||
            (typeof account.user_metadata?.display_name === 'string'
              ? account.user_metadata.display_name
              : '') ||
            profile?.handle ||
            account.email?.split('@')[0] ||
            (ar ? 'مستخدم جديد' : 'New account');
          authUsers.push({
            id: account.id,
            displayName: display,
            handle: profile?.handle ?? '',
            email: account.email ?? '',
            roles: (profile?.roles ?? []).filter(staffRole),
            createdAt: account.created_at || profile?.createdAt || '',
            lastSignInAt: account.last_sign_in_at ?? null,
            hasProfile: Boolean(profile),
            isArtist: artistOwners.has(account.id),
          });
        }
        if (batch.length < 1000) break;
      }
      registered = authUsers;
    } catch (error) {
      authUnavailable = true;
      console.error('Admin registered users: auth listing unavailable', error);
      // Preserve a useful profile list instead of displaying zero accounts.
    }
  }

  registered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const q = (filters.q ?? '').trim().toLocaleLowerCase().slice(0, 120);
  const role = ['all', 'listener', 'artist', 'moderator', 'admin', 'super_admin'].includes(
    filters.role ?? '',
  ) ? filters.role! : 'all';
  const filtered = registered.filter((row) => {
    const matchesRole =
      role === 'all' ||
      (role === 'listener' && row.roles.length === 0 && !row.isArtist) ||
      (role === 'artist' && row.isArtist) ||
      row.roles.includes(role as RegisteredUser['roles'][number]);
    const matchesText =
      !q ||
      [row.displayName, row.handle, row.email, row.id].some((value) =>
        value.toLocaleLowerCase().includes(q),
      );
    return matchesRole && matchesText;
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = /^\d{1,6}$/.test(filters.page ?? '')
    ? Number(filters.page)
    : 1;
  const page = Math.min(totalPages, Math.max(1, requestedPage));
  const users = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const href = (number: number) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (role !== 'all') params.set('role', role);
    params.set('page', String(number));
    return `/${locale}/admin/users?${params.toString()}`;
  };
  const recent = registered.filter((row) => {
    const timestamp = Date.parse(row.createdAt);
    return Number.isFinite(timestamp) && timestamp >= Date.now() - 30 * 86400000;
  }).length;

  return (
    <div className="admin-workspace space-y-3">
      <header className="rounded-xl border border-[#294550] bg-[#101d22] p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-widest text-[#83c6d4]">
              {ar ? 'المستخدمون / إدارة الحسابات' : 'PEOPLE / ACCOUNTS'}
            </p>
            <h2 className="mt-1 text-xl font-black text-white sm:text-2xl">
              {ar ? 'المستخدمون المسجلون' : 'Registered users'}
            </h2>
            <p className="mt-1 text-xs text-[#9fb7c0]">
              {ar
                ? 'الحسابات المسجلة، وتاريخ الانضمام، وآخر تسجيل دخول.'
                : 'Registered accounts, signup dates, and last sign-in.'}
            </p>
          </div>
          <span className="rounded-lg border border-[#305b68] bg-[#173440] px-3 py-2 text-xs font-bold text-[#b8e4ef]">
            {ar ? 'حسابات حقيقية' : 'Live accounts'}
          </span>
        </div>
      </header>

      {authUnavailable && (
        <div role="alert" className="rounded-xl border border-amber-700/70 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
          {ar
            ? 'تعذر الوصول لقائمة Supabase Auth حاليًا؛ المعروض حسابات البروفايل فقط وقد تكون القائمة غير كاملة.'
            : 'Supabase Auth is temporarily unavailable. Showing profile records only; the list may be incomplete.'}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { label: ar ? 'إجمالي الحسابات' : 'Total accounts', count: registered.length },
          { label: ar ? 'جديد آخر 30 يوم' : 'Joined in 30 days', count: recent },
          { label: ar ? 'الفنانون' : 'Artists', count: registered.filter((row) => row.isArtist).length },
          { label: ar ? 'الإدارة' : 'Staff', count: registered.filter((row) => row.roles.length > 0).length },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-[#2a4650] bg-[#111f25] p-3">
            <strong className="text-xl font-black text-white">{stat.count.toLocaleString(ar ? 'ar-EG' : 'en-US')}</strong>
            <p className="mt-1 text-[11px] text-[#9db6bf]">{stat.label}</p>
          </div>
        ))}
      </div>

      <form method="get" className="flex flex-wrap items-end gap-2 rounded-xl border border-[#294550] bg-[#0e1a20] p-2.5">
        <label className="min-w-[190px] flex-1 text-xs text-[#9db6bf]">
          {ar ? 'بحث بالاسم أو الإيميل أو اسم المستخدم' : 'Search name, email, or handle'}
          <input name="q" type="search" maxLength={120} defaultValue={filters.q ?? ''}
            placeholder={ar ? 'ابحث عن مستخدم...' : 'Find an account...'}
            className="mt-1 min-h-10 w-full rounded-lg border border-[#34545e] bg-[#091418] px-3 text-sm text-white outline-none focus:border-cyan-500" />
        </label>
        <label className="min-w-[155px] text-xs text-[#9db6bf]">
          {ar ? 'نوع الحساب' : 'Account type'}
          <select name="role" defaultValue={role}
            className="mt-1 min-h-10 w-full rounded-lg border border-[#34545e] bg-[#091418] px-3 text-sm text-white">
            <option value="all">{ar ? 'الكل' : 'All accounts'}</option>
            <option value="listener">{ar ? 'مستمع' : 'Listeners'}</option>
            <option value="artist">{ar ? 'فنان' : 'Artists'}</option>
            <option value="moderator">{ar ? 'مشرف' : 'Moderators'}</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super admin</option>
          </select>
        </label>
        <button type="submit" className="min-h-10 rounded-lg border border-[#34889b] bg-[#135c70] px-5 text-xs font-bold text-white hover:bg-[#19788b]">
          {ar ? 'بحث' : 'Search'}
        </button>
        <Link href={`/${locale}/admin/users`} className="inline-flex min-h-10 items-center rounded-lg border border-[#35505a] px-3 text-xs text-[#b4cad2]">
          {ar ? 'مسح الفلاتر' : 'Reset'}
        </Link>
      </form>

      <div className="flex items-center justify-between gap-3 text-[11px] text-[#9fb7c0]">
        <span>{ar ? 'عرض' : 'Showing'} {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(filtered.length, page * PAGE_SIZE)} / {filtered.length}</span>
        <span>{ar ? 'الأحدث تسجيلًا أولًا' : 'Newest signups first'}</span>
      </div>

      {users.length === 0 ? (
        <div className="rounded-xl border border-[#294550] bg-[#111e24] p-8 text-center text-sm text-[#b4c7cf]">
          {ar ? 'مفيش حسابات مطابقة للبحث.' : 'No matching accounts.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#294550] bg-[#0d191e]">
          <table className="w-full min-w-[740px] border-collapse text-start text-xs">
            <thead className="bg-[#18303a] text-[10px] uppercase tracking-wider text-[#b6d4dd]">
              <tr>
                <th className="px-3 py-3 text-start">{ar ? 'المستخدم' : 'User'}</th>
                <th className="px-3 py-3 text-start">{ar ? 'نوع الحساب' : 'Account type'}</th>
                <th className="px-3 py-3 text-start">{ar ? 'تاريخ التسجيل' : 'Joined'}</th>
                <th className="px-3 py-3 text-start">{ar ? 'آخر دخول' : 'Last sign-in'}</th>
                <th className="px-3 py-3 text-start">{ar ? 'الإجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((row) => {
                const quota = db.quotaLimits.find((limit) => limit.ownerId === row.id);
                return (
                  <tr key={row.id} className="border-t border-[#28414b] align-middle hover:bg-[#142a32]">
                    <td className="max-w-[275px] px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#326172] bg-[#173945] font-bold text-[#a7dce9]">
                          {(row.displayName || '?').charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div dir="auto" className="truncate font-semibold text-white">{row.displayName}</div>
                          <div dir="auto" className="truncate text-[11px] text-[#a4b9c1]">{row.email || (ar ? 'بدون إيميل' : 'No email')}</div>
                          {row.handle && <div dir="auto" className="truncate text-[10px] text-[#779aa6]">@{row.handle}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded-full border border-[#345862] bg-[#16323d] px-2 py-1 text-[10px] font-semibold text-[#a9d5e0]">
                        {row.roles.length > 0
                          ? row.roles.join(', ')
                          : row.isArtist
                            ? (ar ? 'فنان' : 'Artist')
                            : (ar ? 'مستمع' : 'Listener')}
                      </span>
                      {!row.hasProfile && (
                        <div className="mt-1 text-[10px] text-amber-300">
                          {ar ? 'البروفايل غير مكتمل' : 'Profile missing'}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-[#c0d2d9]">{dateLabel(row.createdAt, locale)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-[#c0d2d9]">{dateLabel(row.lastSignInAt, locale)}</td>
                    <td className="px-3 py-2">
                      {row.hasProfile ? (
                        <details className="group relative">
                          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center rounded-lg border border-[#365e6b] bg-[#173442] px-3 font-semibold text-[#bae4ee] [&::-webkit-details-marker]:hidden">
                            {ar ? 'إدارة' : 'Manage'} <span aria-hidden="true" className="ms-1.5">⌄</span>
                          </summary>
                          <div className="mt-2 min-w-[230px] space-y-3 rounded-lg border border-[#375e6b] bg-[#10242c] p-3">
                            <div className="text-[10px] text-[#98b4c0]">
                              {ar ? 'معرّف الحساب' : 'Account ID'}: <span dir="ltr" className="break-all">{row.id}</span>
                            </div>
                            {isSuperAdmin && (
                              <div>
                                <p className="mb-1 text-[10px] text-[#a5c1cb]">{ar ? 'الصلاحيات' : 'Staff role'}</p>
                                <AdminRoleForm userId={row.id} currentRole={row.roles[0] ?? null} />
                              </div>
                            )}
                            <div>
                              <p className="mb-1 text-[10px] text-[#a5c1cb]">{ar ? 'حد الرفع اليومي' : 'Daily upload quota'}</p>
                              <AdminQuotaForm userId={row.id} currentLimit={quota?.dailyLimit ?? 5} />
                            </div>
                          </div>
                        </details>
                      ) : (
                        <span className="text-[11px] text-[#8da7b0]">
                          {ar ? 'غير متاح قبل إنشاء البروفايل' : 'Requires profile'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label={ar ? 'صفحات المستخدمين' : 'User pages'} className="flex flex-wrap items-center justify-center gap-3">
          {page > 1 && <Link href={href(page - 1)} className="rounded-lg border border-[#366170] px-4 py-2 text-xs text-[#c0e6ee]">{ar ? 'السابق' : 'Previous'}</Link>}
          <span className="text-xs text-[#a2b8c2]">{page} / {totalPages}</span>
          {page < totalPages && <Link href={href(page + 1)} className="rounded-lg border border-[#366170] px-4 py-2 text-xs text-[#c0e6ee]">{ar ? 'التالي' : 'Next'}</Link>}
        </nav>
      )}
    </div>
  );
}
