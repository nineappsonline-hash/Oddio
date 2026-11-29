import Link from 'next/link';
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
import { Artwork } from '@/components/ui/Artwork';
import { AdminTrackDecision } from '@/components/admin/AdminActions';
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
    title: t('admin.trackReview'),
    description: t('admin.subtitle'),
    path: '/admin/review',
    noindex: true,
  });
}

export default async function AdminReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; status?: string; age?: string; sort?: string }>;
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
  const canDecide = user.roles.includes('admin') || user.roles.includes('super_admin');
  const q = (filters.q ?? '').trim().toLocaleLowerCase();
  const status = filters.status ?? 'all';
  const age = filters.age === 'overdue' ? 'overdue' : 'all';
  const sort = filters.sort === 'newest' ? 'newest' : 'oldest';
  const tracks = data.pendingTracks
    .filter(
      (track) =>
        (age !== 'overdue' ||
          Date.now() - new Date(track.createdAt).getTime() >= 48 * 3600000) &&
        (status === 'all' || track.reviewStatus === status) &&
        (!q ||
          [track.title, track.artist?.name ?? '', track.id].some((value) =>
            value.toLocaleLowerCase().includes(q),
          )),
    )
    .sort(
      (a, b) =>
        (sort === 'newest' ? -1 : 1) *
        (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    );

  return (
    <div className="admin-workspace space-y-3">
      <header className="rounded-xl border border-[#28414a] bg-[#0e1a20] p-3 sm:p-4">
        <p className="mb-2 text-[10px] font-black tracking-[0.18em] text-[#84c4d4]">
          TRACK REVIEW
        </p>
        <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-[27px]">
          {locale === 'ar' ? 'قائمة مراجعة الأغاني' : 'Track review queue'}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {locale === 'ar'
            ? 'الأقدم أولًا. راجع الملف والبيانات قبل اتخاذ القرار.'
            : 'Oldest first. Check the audio and metadata before making a decision.'}
        </p>
        <form
          method="get"
          className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-[#28434d] bg-[#0b151a] p-2 sm:p-3"
        >
          <label className="min-w-48 flex-1 text-xs text-muted">
            {locale === 'ar'
              ? 'بحث بالعنوان أو الفنان أو المعرّف'
              : 'Search title, artist or ID'}
            <input
              name="q"
              defaultValue={filters.q ?? ''}
              className="input mt-2 min-h-11 w-full rounded-xl border border-[#3a5c69] bg-[#10181c] px-3 text-white outline-none focus:border-[#84bfd0]"
            />
          </label>
          <label className="text-xs text-muted">
            {locale === 'ar' ? 'الحالة' : 'Status'}
            <select
              name="status"
              defaultValue={status}
              className="input mt-2 min-h-11 min-w-40 rounded-xl border border-[#3a5c69] bg-[#10181c] px-3 text-white outline-none focus:border-[#84bfd0]"
            >
              <option value="all">
                {locale === 'ar' ? 'كل الحالات' : 'All statuses'}
              </option>
              <option value="pending_review">Pending review</option>
              <option value="ready_for_review">Ready for review</option>
              <option value="processing">Processing</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            {locale === 'ar' ? 'الأولوية' : 'Priority'}
            <select
              name="age"
              defaultValue={age}
              className="input mt-2 min-h-11 rounded-xl border border-[#3a5c69] bg-[#10181c] px-3 text-white"
            >
              <option value="all">{locale === 'ar' ? 'كل الطلبات' : 'All items'}</option>
              <option value="overdue">
                {locale === 'ar' ? 'متأخر أكثر من 48 ساعة' : 'Overdue · 48h+'}
              </option>
            </select>
          </label>
          <label className="text-xs text-muted">
            {locale === 'ar' ? 'الترتيب' : 'Sort'}
            <select
              name="sort"
              defaultValue={sort}
              className="input mt-2 min-h-11 rounded-xl border border-[#3a5c69] bg-[#10181c] px-3 text-white"
            >
              <option value="oldest">
                {locale === 'ar' ? 'الأقدم أولًا' : 'Oldest first'}
              </option>
              <option value="newest">
                {locale === 'ar' ? 'الأحدث أولًا' : 'Newest first'}
              </option>
            </select>
          </label>
          <button
            type="submit"
            className="min-h-11 rounded-xl border border-[#397b90] bg-[#165569] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#20718b]"
          >
            {locale === 'ar' ? 'تطبيق' : 'Apply'}
          </button>
          <Link
            href={`/${locale}/admin/review`}
            className="rounded-xl border border-white/10 px-4 py-3 text-sm text-muted"
          >
            {locale === 'ar' ? 'مسح' : 'Clear'}
          </Link>
        </form>
        <p className="mt-3 text-xs text-muted">
          {tracks.length} / {data.pendingTracks.length}{' '}
          {locale === 'ar' ? 'أغنية' : 'tracks'}
        </p>
      </header>
      <Link
        href={`/${locale}/admin/podcasts`}
        className="inline-flex rounded-lg border border-[#25515b] bg-[#102932] px-3 py-2 text-xs font-bold text-[#b4dce4] hover:bg-[#163c47]"
      >
        {locale === 'ar' ? 'مراجعة حلقات البودكاست ←' : 'Review podcast episodes →'}
      </Link>
      {tracks.length === 0 ? (
        <EmptyState title={t('admin.noTracks')} />
      ) : (
        tracks.map((track) => (
          <article
            key={track.id}
            className="overflow-hidden rounded-xl border border-[#2a4650] bg-[#0e1d23] transition-colors hover:border-[#4a7e8f]"
          >
            <div className="flex flex-wrap items-center gap-3 p-3 sm:p-3.5">
              <Artwork
                title={track.title}
                url={track.artwork.url}
                accent={track.artwork.accent}
                className="h-12 w-12"
                rounded="rounded-xl"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/${locale}/tracks/${track.id}-${track.slug}`}
                    className="text-sm font-bold text-white hover:text-cyan-300 hover:underline"
                  >
                    {track.title}
                  </Link>
                  <Badge tone="warning">{t(`studio.status.${track.reviewStatus}`)}</Badge>
                  <Badge tone="neutral">{track.visibility}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {track.artist?.name} · {formatDate(track.createdAt, locale)} ·{' '}
                  {track.productionType === 'fully_ai'
                    ? t('track.fullyAi')
                    : t('track.aiAssisted')}
                </p>
                <p dir="auto" className="mt-1 max-w-2xl truncate text-[11px] text-muted">
                  {track.description}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-muted">
                  <span className="rounded-lg border border-white/10 px-2 py-1">
                    {locale === 'ar' ? 'المدة' : 'Duration'}:{' '}
                    {track.durationMs
                      ? `${Math.floor(track.durationMs / 60000)}:${String(Math.floor((track.durationMs % 60000) / 1000)).padStart(2, '0')}`
                      : '—'}
                  </span>
                  <span className="rounded-lg border border-white/10 px-2 py-1">
                    {locale === 'ar' ? 'الصوت' : 'Audio'}:{' '}
                    {track.audio?.format?.toUpperCase() ?? 'Missing'}
                  </span>
                  <span className="rounded-lg border border-white/10 px-2 py-1">
                    {locale === 'ar' ? 'المعالجة' : 'Processing'}:{' '}
                    {track.audio?.processingStatus ?? '—'}
                  </span>
                  <span className="rounded-lg border border-white/10 px-2 py-1">
                    {locale === 'ar' ? 'الحجم' : 'Size'}:{' '}
                    {track.audio?.bytes
                      ? `${(track.audio.bytes / 1048576).toFixed(1)} MB`
                      : '—'}
                  </span>
                  {Date.now() - new Date(track.createdAt).getTime() > 48 * 3600000 && (
                    <span className="rounded-lg bg-amber-400/10 px-2 py-1 font-bold text-amber-300">
                      {locale === 'ar' ? 'أكثر من 48 ساعة' : 'Waiting over 48h'}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[10px] text-muted">
                  {t('track.aiTools')}: {track.aiTools || '—'} · {t('track.genre')}:{' '}
                  {track.genre
                    ? locale === 'ar'
                      ? track.genre.labelAr
                      : track.genre.labelEn
                    : '—'}
                </p>
              </div>
            </div>
            <div className="border-t border-[#2c4550] bg-[#0c191e] p-3 sm:p-3.5">
              {canDecide ? (
                <div className="mb-3 rounded-xl border border-[#315762] bg-[#102a32] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <strong className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-200">
                      {locale === 'ar' ? 'اتخاذ قرار' : 'Review decision'}
                    </strong>
                    <span className="text-[10px] text-[#9eb8c1]">
                      {locale === 'ar'
                        ? 'استمع وراجع الأغنية قبل الموافقة'
                        : 'Listen and check metadata before approval'}
                    </span>
                  </div>
                  <AdminTrackDecision
                    trackId={track.id}
                    audioReady={
                      track.audio?.processingStatus === 'ready' ||
                      (track.audio?.format === 'mp3' && Boolean(track.audio?.sha256))
                    }
                  />
                </div>
              ) : (
                <p className="mb-2 text-xs text-[#9eb8c1]">
                  {locale === 'ar'
                    ? 'حسابك لديه صلاحية العرض فقط.'
                    : 'Read-only: decisions require admin access.'}
                </p>
              )}
              <details className="group rounded-lg border border-[#2d4b55] bg-[#0f2229] p-2.5">
                <summary className="cursor-pointer text-xs font-semibold text-cyan-200">
                  {locale === 'ar'
                    ? 'عرض مشغل الصوت ومعلومات المراجعة'
                    : 'Audio preview & review details'}{' '}
                  <span className="inline-block transition-transform group-open:rotate-180">
                    ⌄
                  </span>
                </summary>
                <div className="mt-3 space-y-2">
                  <p className="text-[10px] font-extrabold tracking-[.16em] text-[#89c2d2]">
                    AUDIO PREVIEW
                  </p>
                  <p className="text-xs font-semibold text-muted">
                    {locale === 'ar'
                      ? 'استمع للأغنية قبل اتخاذ القرار'
                      : 'Listen before making a decision'}
                  </p>
                  {track.audio ? (
                    <>
                      {track.audio.processingStatus !== 'ready' && (
                        <p
                          role="status"
                          className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200"
                        >
                          {locale === 'ar'
                            ? 'الملف الأصلي موجود، لكن تجهيز نسخة البث لم يكتمل بعد. يمكنك الاستماع للملف الأصلي للمراجعة، ولن يتم نشر الأغنية قبل اكتمال المعالجة.'
                            : 'Original audio is uploaded, but streaming processing is not complete. You can preview the original. Approval is disabled until processing finishes; you can still request changes or reject.'}
                        </p>
                      )}
                      <audio
                        controls
                        preload="metadata"
                        className="w-full"
                        src={`/api/admin/tracks/${track.id}/preview`}
                        aria-label={`Preview ${track.title}`}
                      />
                    </>
                  ) : (
                    <p
                      role="alert"
                      className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200"
                    >
                      {locale === 'ar'
                        ? 'ملف الصوت غير موجود. لا يمكن الموافقة على الأغنية قبل إعادة رفعها.'
                        : 'Audio file is missing. The artist must re-upload the track before approval.'}
                    </p>
                  )}
                </div>
              </details>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
