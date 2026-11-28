import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { EmptyState } from '@/components/ui/EmptyState';
import { AdminNavigation } from '@/components/admin/AdminNavigation';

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
    <div className="admin-console-shell relative isolate min-w-0 rounded-[24px] border border-[#233d49] bg-[radial-gradient(ellipse_at_80%_0%,rgba(25,79,95,0.22),transparent_46%),#0b151b] p-3 text-white shadow-[0_20px_65px_rgba(0,0,0,.12)] sm:p-5 lg:p-6" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#273e49] pb-5">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#83b9c8]">{locale === 'ar' ? 'مركز إدارة المنصة' : 'ODDIO / OPERATIONS'}</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">{locale === 'ar' ? 'لوحة إدارة Oddio' : 'Oddio Admin'}<span className="text-[#71b3c6]">.</span></h1>
          <p className="mt-1 text-xs text-[#92aab6]">{t('admin.subtitle')}</p>
        </div>
        <span className="rounded-full border border-[#376474] bg-[#193943] px-3 py-1.5 text-[10px] font-bold text-[#b5e1ed]">{locale === 'ar' ? 'إدارة آمنة' : 'STAFF WORKSPACE'}</span>
      </header>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)] xl:gap-7">
        <div className="min-w-0 lg:sticky lg:top-24">
          <AdminNavigation locale={locale} roles={user.roles} />
        </div>
        <main id="admin-content" className="admin-console-content min-w-0 space-y-6 [&_.card]:border-[#2b4652] [&_.card]:bg-[#15262e] [&_.card]:shadow-none [&_.input]:border-[#3b5965] [&_.input]:bg-[#10212a] [&_.input]:text-white [&_select]:text-white">
          {children}
        </main>
      </div>
    </div>
  );
}
