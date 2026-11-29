import { redirect } from 'next/navigation';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { getAdminData } from '@/lib/data/queries';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatDate } from '@/lib/utils';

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
    title: t('admin.audit'),
    description: t('admin.subtitle'),
    path: '/admin/audit',
    noindex: true,
  });
}

export default async function AdminAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; days?: string; sort?: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const t = createTranslator(locale);
  const filters = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login`);
  if (!user.roles.some((role) => role === 'admin' || role === 'super_admin'))
    redirect(`/${locale}`);
  const data = getAdminData(
    demoMode ? readDb() : await loadDbFromSupabase(),
    user.roles[0]!,
  );

  const q = (filters.q ?? '').trim().toLocaleLowerCase();
  const days = filters.days === '7' ? 7 : filters.days === '30' ? 30 : 0;
  const sort = filters.sort === 'oldest' ? 'oldest' : 'newest';
  const threshold = days > 0 ? Date.now() - days * 86400000 : 0;
  const entries = data.auditLogs
    .filter(
      (entry) =>
        (threshold === 0 || new Date(entry.createdAt).getTime() >= threshold) &&
        (!q ||
          [entry.action, entry.entityType, entry.entityId, entry.actorName].some(
            (value) => value.toLocaleLowerCase().includes(q),
          )),
    )
    .sort(
      (a, b) =>
        (sort === 'newest' ? -1 : 1) *
        (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    );
  if (data.auditLogs.length === 0) return <EmptyState title={t('common.noResults')} />;

  return (
    <div className="admin-workspace space-y-5">
      <header className="rounded-xl border border-[#365865] bg-[#101e25] p-3 sm:p-4">
        <p className="text-[10px] font-black tracking-[.19em] text-[#8cc7d8]">
          SYSTEM / ACTIVITY CENTER
        </p>
        <h2 className="mt-2 text-2xl font-black text-white">
          {locale === 'ar' ? 'مركز نشاط الإدارة' : 'Admin activity center'}
          <span className="text-[#77b9cb]">.</span>
        </h2>
        <p className="mt-2 text-xs text-[#a7bdc7]">
          {locale === 'ar'
            ? 'راجع إجراءات الفريق وابحث حسب المستخدم أو العنصر أو نوع الإجراء.'
            : 'Review staff actions by operator, target record and action type.'}
        </p>
      </header>
      <form
        method="get"
        className="card flex flex-wrap items-end gap-3 rounded-xl border border-[#344147] bg-[linear-gradient(145deg,#193540,#13252e)] p-5"
      >
        <label className="min-w-48 flex-1 text-xs text-muted">
          {locale === 'ar' ? 'بحث في سجل الإجراءات' : 'Search audit events'}
          <input
            name="q"
            defaultValue={filters.q ?? ''}
            className="input mt-2 min-h-11 w-full rounded-xl border border-[#3e6573] bg-[#10242d] px-3 text-white focus:border-[#8dc9d9]"
          />
        </label>
        <label className="text-xs text-muted">
          {locale === 'ar' ? 'الفترة' : 'Period'}
          <select
            name="days"
            defaultValue={String(days)}
            className="mt-2 min-h-11 rounded-xl border border-[#416574] bg-[#112831] px-3 text-xs text-white"
          >
            <option value="0">{locale === 'ar' ? 'كل الفترات' : 'All time'}</option>
            <option value="7">{locale === 'ar' ? 'آخر ٧ أيام' : 'Last 7 days'}</option>
            <option value="30">{locale === 'ar' ? 'آخر ٣٠ يوم' : 'Last 30 days'}</option>
          </select>
        </label>
        <label className="text-xs text-muted">
          {locale === 'ar' ? 'الترتيب' : 'Sort'}
          <select
            name="sort"
            defaultValue={sort}
            className="mt-2 min-h-11 rounded-xl border border-[#416574] bg-[#112831] px-3 text-xs text-white"
          >
            <option value="newest">
              {locale === 'ar' ? 'الأحدث أولًا' : 'Newest first'}
            </option>
            <option value="oldest">
              {locale === 'ar' ? 'الأقدم أولًا' : 'Oldest first'}
            </option>
          </select>
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-xl border border-[#498b9f] bg-[#16586d] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#216b83]"
        >
          {locale === 'ar' ? 'بحث' : 'Search'}
        </button>
        <span className="text-xs text-muted">
          {entries.length} / {data.auditLogs.length}
        </span>
      </form>
      <section
        className="space-y-3 sm:hidden"
        aria-label={locale === 'ar' ? 'أنشطة الإدارة' : 'Staff activities'}
      >
        {entries.length === 0 ? (
          <p className="rounded-xl border border-[#344147] bg-[#171c20] p-5 text-sm text-[#a9c0cb]">
            {locale === 'ar' ? 'لا توجد نتائج مطابقة.' : 'No matching activity.'}
          </p>
        ) : null}
        {entries.map((entry) => (
          <article
            key={entry.id}
            className="rounded-[16px] border border-[#344147] bg-[#171c20] p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <strong dir="auto" className="break-words text-sm text-[#eff8fb]">
                {entry.action}
              </strong>
              <time dateTime={entry.createdAt} className="text-[11px] text-[#8fabb6]">
                {formatDate(entry.createdAt, locale)}
              </time>
            </div>
            <p className="mt-3 text-xs text-[#c6dbe2]">
              {entry.entityType} <span className="text-[#7396a3]">·</span>{' '}
              <span dir="ltr" className="font-mono">
                {entry.entityId.slice(0, 8)}
              </span>
            </p>
            <p dir="auto" className="mt-2 text-xs text-[#8faab5]">
              {locale === 'ar' ? 'بواسطة' : 'By'} {entry.actorName}
            </p>
          </article>
        ))}
      </section>
      <div className="card hidden overflow-x-auto rounded-xl border border-[#344147] bg-[#171c20] sm:block">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-muted">
              <th className="p-3 text-start">{t('admin.action')}</th>
              <th className="p-3 text-start">{t('admin.entity')}</th>
              <th className="p-3 text-start">{t('admin.actor')}</th>
              <th className="p-3 text-start">{t('admin.when')}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id} className="border-b border-white/5 last:border-0">
                <td className="p-3 font-medium text-ink">{entry.action}</td>
                <td className="p-3 text-xs text-muted">
                  {entry.entityType} · {entry.entityId.slice(0, 8)}
                </td>
                <td className="p-3 text-xs text-muted">{entry.actorName}</td>
                <td className="p-3 text-xs text-muted">
                  {formatDate(entry.createdAt, locale)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
