import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { EmptyState } from '@/components/ui/EmptyState';
import { AdminNavigation } from '@/components/admin/AdminNavigation';
import Link from 'next/link';

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const t = createTranslator(locale);
  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/admin`)}`);
  if (!user.roles.length)
    return <EmptyState title={t('admin.noAccess')} body={t('admin.noAccessBody')} />;

  return (
    <div
      className="oddio-compact-workspace admin-console-shell relative isolate min-w-0 rounded-[24px] border border-[#393951] bg-[#202035] p-3 text-white shadow-[0_20px_65px_rgba(0,0,0,.12)] sm:p-5 lg:p-4"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#393951] pb-3">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#d0fa52]">
            {locale === 'ar' ? 'مركز إدارة المنصة' : 'ODDIO / OPERATIONS'}
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {locale === 'ar' ? 'لوحة إدارة Oddio' : 'Oddio Admin'}
            <span className="text-[#d0fa52]">.</span>
          </h1>
          <p className="mt-1 text-xs text-[#a5a5bb]">{t('admin.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${locale}/admin/search`}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#4b4b69] bg-[#343353] px-4 text-xs font-bold text-[#f5f5fa] hover:bg-[#45456a]"
          >
            <span aria-hidden="true">⌕</span>{' '}
            {locale === 'ar' ? 'بحث في المنصة' : 'Search platform'}
          </Link>
          {user.roles.some((role) => role === 'admin' || role === 'super_admin') ? (
            <Link
              href={`/${locale}/admin/audit`}
              className="inline-flex min-h-10 items-center rounded-xl border border-[#444464] px-3 text-xs font-semibold text-[#c5c3df]"
            >
              {locale === 'ar' ? 'نشاط الإدارة' : 'Staff activity'}
            </Link>
          ) : null}
          <span className="rounded-full border border-[#444464] bg-[#343353] px-3 py-1.5 text-[10px] font-bold text-[#d0fa52]">
            {locale === 'ar' ? 'إدارة آمنة' : 'STAFF WORKSPACE'}
          </span>
        </div>
      </header>
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[230px_minmax(0,1fr)] xl:gap-5">
        <div className="min-w-0 lg:sticky lg:top-24">
          <AdminNavigation locale={locale} roles={user.roles} />
        </div>
        <main
          id="admin-content"
          className="admin-console-content min-w-0 space-y-3 [&_.card]:border-[#393951] [&_.card]:bg-[#25253b] [&_.card]:shadow-none [&_.input]:border-[#41415d] [&_.input]:bg-[#15151f] [&_.input]:text-white [&_select]:text-white"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
