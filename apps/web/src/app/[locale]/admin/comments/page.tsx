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
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { AdminCommentToggle } from '@/components/admin/AdminActions';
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
    title: t('admin.comments'),
    description: t('admin.subtitle'),
    path: '/admin/comments',
    noindex: true,
  });
}

export default async function AdminCommentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const t = createTranslator(locale);
  const filters = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login`);
  if (user.roles.length === 0) redirect(`/${locale}`);
  const db = demoMode ? readDb() : await loadDbFromSupabase();
  const data = getAdminData(db, user.roles[0]!);
  const canModerateComments =
    user.roles.includes('admin') || user.roles.includes('super_admin');
  const trackTitle = new Map(db.tracks.map((track) => [track.id, track.title]));
  const q = (filters.q ?? '').trim().toLocaleLowerCase();
  const status = filters.status ?? 'pending';
  const comments = data.comments.filter(
    (comment) =>
      (status === 'all' || comment.status === status) &&
      (!q ||
        [comment.body, comment.userName, trackTitle.get(comment.trackId) ?? ''].some(
          (value) => value.toLocaleLowerCase().includes(q),
        )),
  );

  return (
    <div className="admin-workspace space-y-5">
      <header className="rounded-xl border border-[#315461] bg-[#101e25] p-3 sm:p-4">
        <p className="mb-2 text-[10px] font-black tracking-[.19em] text-[#87c4d5]">
          TRUST &amp; SAFETY
        </p>
        <h2 className="text-[26px] font-black tracking-tight text-white">
          {locale === 'ar' ? 'مراجعة التعليقات' : 'Comment moderation'}
        </h2>
        <p className="mt-2 text-xs text-[#9bb5bf]">
          {locale === 'ar'
            ? 'فرز التعليقات المعلقة والمخفية ومراجعة القرارات.'
            : 'Filter pending, visible and hidden comments before moderating.'}
        </p>
      </header>
      <form
        method="get"
        className="card flex flex-wrap items-end gap-3 rounded-xl border border-[#344147] bg-[linear-gradient(145deg,#193540,#13252e)] p-5"
      >
        <label className="min-w-48 flex-1 text-xs text-muted">
          {locale === 'ar' ? 'بحث في التعليقات' : 'Search comments'}
          <input
            name="q"
            defaultValue={filters.q ?? ''}
            className="input mt-2 min-h-11 w-full rounded-xl border border-[#3e6573] bg-[#10242d] px-3 text-white focus:border-[#8dc9d9]"
          />
        </label>
        <label className="text-xs text-muted">
          {locale === 'ar' ? 'الحالة' : 'Status'}
          <select
            name="status"
            defaultValue={status}
            className="input mt-2 min-h-11 min-w-40 rounded-xl border border-[#3e6573] bg-[#10242d] px-3 text-white focus:border-[#8dc9d9]"
          >
            <option value="all">All</option>
            <option value="pending">Pending approval</option>
            <option value="visible">Approved</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-xl border border-[#498b9f] bg-[#16586d] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#216b83]"
        >
          {locale === 'ar' ? 'تطبيق' : 'Apply'}
        </button>
        <span className="text-xs text-muted">
          {comments.length} / {data.comments.length}
        </span>
      </form>
      {comments.length === 0 ? (
        <EmptyState title={t('admin.commentsEmpty')} />
      ) : (
        comments.map((comment) => (
          <article
            key={comment.id}
            className="card flex flex-wrap items-start gap-4 rounded-xl border border-[#345664] bg-[#171c20] p-5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink">{comment.userName}</span>
                <Badge tone={comment.status === 'visible' ? 'success' : 'warning'}>
                  {comment.status}
                </Badge>
                <span className="text-[11px] text-muted">
                  {formatDate(comment.createdAt, locale)}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-line break-words text-sm text-ink/85">
                {comment.body}
              </p>
              <p className="mt-1 text-[11px] text-muted">
                {comment.timestampSeconds != null
                  ? `${Math.floor(comment.timestampSeconds / 60)}:${String(comment.timestampSeconds % 60).padStart(2, '0')} · `
                  : ''}
                {trackTitle.get(comment.trackId) ?? comment.trackId}
              </p>
            </div>
            {canModerateComments ? (
              <AdminCommentToggle commentId={comment.id} status={comment.status} />
            ) : (
              <p className="rounded-lg border border-[#3b5662] bg-[#151c20] px-3 py-2 text-xs text-[#a9c5ce]">
                {locale === 'ar'
                  ? 'عرض فقط — القرارات تتطلب صلاحية أدمن.'
                  : 'Read only — decisions require admin access.'}
              </p>
            )}
          </article>
        ))
      )}
    </div>
  );
}
