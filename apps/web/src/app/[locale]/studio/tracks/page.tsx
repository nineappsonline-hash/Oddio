import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  EyeOff,
  Music2,
  ChevronDown,
  UploadCloud,
} from 'lucide-react';
import { redirect } from 'next/navigation';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase, serviceClient } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { TrackChangeUploader } from '@/components/studio/TrackChangeUploader';
import { getStudioData } from '@/lib/data/queries';
import { env } from '@/lib/env';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { EmptyState } from '@/components/ui/EmptyState';
import { ButtonLink } from '@/components/ui/Button';
import { StudioTrackActions } from '@/components/studio/StudioTrackActions';
import { ReviewMusicTags } from '@/components/studio/ReviewMusicTags';
import { TrackReviewAppeal } from '@/components/studio/TrackReviewAppeal';
import { OfflineRightsConsent } from '@/components/studio/OfflineRightsConsent';
import { formatDate, formatNumber } from '@/lib/utils';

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
    title: t('studio.trackList'),
    description: t('studio.subtitle'),
    path: '/studio/tracks',
    noindex: true,
  });
}

export default async function StudioTracksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; status?: string; sort?: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const t = createTranslator(locale);
  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login`);
  if (!user.isArtistManager) redirect(`/${locale}/apply/artist`);
  const data = getStudioData(demoMode ? readDb() : await loadDbFromSupabase(), user, {
    demoDailyLimit: env.uploadDailyLimit,
  });
  const { data: approvedLyrics } =
    !demoMode && data.tracks.length
      ? await serviceClient()
          .from('tracks')
          .select('id,synced_lyrics_srt')
          .in(
            'id',
            data.tracks.map((track) => track.id),
          )
      : { data: [] };
  const { data: changeRequests } =
    !demoMode && data.tracks.length
      ? await serviceClient()
          .from('track_change_requests')
          .select('track_id,change_type,status,created_at')
          .eq('artist_user_id', user.id)
          .in(
            'track_id',
            data.tracks.map((track) => track.id),
          )
          .order('created_at', { ascending: false })
      : { data: [] };

  const { data: privateMusicTags } =
    !demoMode && data.tracks.length
      ? await serviceClient()
          .from('audio_tag_suggestions')
          .select('track_id,suggestion')
          .in(
            'track_id',
            data.tracks.map((track) => track.id),
          )
      : { data: [] };

  const { data: recentAppeals } =
    !demoMode && data.tracks.length
      ? await serviceClient()
          .from('track_review_appeals')
          .select('track_id,status,created_at')
          .eq('artist_user_id', user.id)
          .in(
            'track_id',
            data.tracks.map((track) => track.id),
          )
          .order('created_at', { ascending: false })
      : { data: [] };

  const { data: offlinePermissions } =
    !demoMode && data.tracks.length
      ? await serviceClient()
          .from('track_offline_permissions')
          .select('track_id,allowed')
          .eq('artist_user_id', user.id)
          .in(
            'track_id',
            data.tracks.map((track) => track.id),
          )
      : { data: [] };

  const search = await searchParams;
  const q = (search.q ?? '').trim().slice(0, 100);
  const status = [
    'all',
    'approved',
    'pending',
    'changes',
    'rejected',
    'draft',
    'unpublished',
  ].includes(search.status ?? 'all')
    ? (search.status ?? 'all')
    : 'all';
  const sort = search.sort === 'oldest' ? 'oldest' : 'newest';
  const filteredTracks = data.tracks
    .filter((track) => {
      const match =
        !q ||
        [track.title, track.id, track.artist?.name ?? ''].some((value) =>
          value.toLocaleLowerCase().includes(q.toLocaleLowerCase()),
        );
      const review = track.reviewStatus;
      const inStatus =
        status === 'all' ||
        (status === 'pending'
          ? ['pending_review', 'ready_for_review'].includes(review)
          : status === 'unpublished'
            ? track.publishStatus !== 'published'
            : status === 'changes'
              ? ['changes_requested', 'rejected'].includes(review)
              : review === status);
      return match && inStatus;
    })
    .sort(
      (a, b) =>
        (sort === 'newest' ? -1 : 1) *
        (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()),
    );

  const approvedCount = data.tracks.filter(
    (track) => track.reviewStatus === 'approved',
  ).length;
  const pendingCount = data.tracks.filter((track) =>
    ['pending_review', 'ready_for_review'].includes(track.reviewStatus),
  ).length;
  const needsActionCount = data.tracks.filter((track) =>
    ['changes_requested', 'rejected'].includes(track.reviewStatus),
  ).length;
  const unpublishedCount = data.tracks.filter(
    (track) => track.publishStatus !== 'published',
  ).length;
  const rejectedCount = data.tracks.filter(
    (track) => track.reviewStatus === 'rejected',
  ).length;

  return (
    <div className="studio-workspace space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#424242] bg-[#171717] p-3 sm:p-4">
        <div className="flex items-center gap-4">
          <div className="grid h-10 w-10 place-items-center rounded-lg border border-[#424242] bg-[#202020] text-[#dedede]">
            <Music2 size={25} />
          </div>
          <div>
            <h1 className="text-xl font-black text-white sm:text-2xl">
              {locale === 'ar' ? 'أغانيك' : 'Your Tracks'}
            </h1>
            <p className="mt-1 text-xs text-[#dedede]">
              {locale === 'ar'
                ? 'تابع أغانيك وحالة المراجعة والنشر.'
                : 'Manage your music, reviews, and publishing status.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-[#dedede]">
            {t('studio.quotaRemaining', {
              remaining: String(data.quota.remaining),
              limit: String(data.quota.dailyLimit),
            })}
          </span>
          <Link
            href={`/${locale}/studio/tracks/new`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#424242] bg-[#303030] px-4 text-sm font-bold text-white transition hover:bg-[#303030]"
          >
            <UploadCloud size={17} />
            {t('studio.uploadTrack')}
          </Link>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {[
          {
            key: 'all',
            label: locale === 'ar' ? 'كل الأغاني' : 'Total tracks',
            count: data.tracks.length,
            icon: <Music2 size={21} />,
            color: 'text-cyan-300 border-[#424242] bg-[#171717]',
          },
          {
            key: 'approved',
            label: locale === 'ar' ? 'مقبولة' : 'Approved',
            count: approvedCount,
            icon: <CheckCircle2 size={21} />,
            color: 'text-emerald-400 border-emerald-900 bg-emerald-950/30',
          },
          {
            key: 'pending',
            label: locale === 'ar' ? 'قيد المراجعة' : 'Pending review',
            count: pendingCount,
            icon: <Clock3 size={21} />,
            color: 'text-amber-400 border-amber-900 bg-amber-950/30',
          },
          {
            key: 'changes',
            label: locale === 'ar' ? 'تحتاج إجراء' : 'Needs action',
            count: needsActionCount,
            icon: <AlertCircle size={21} />,
            color: 'text-rose-400 border-rose-900 bg-rose-950/30',
          },
          {
            key: 'unpublished',
            label: locale === 'ar' ? 'غير منشورة' : 'Unpublished',
            count: unpublishedCount,
            icon: <EyeOff size={21} />,
            color: 'text-slate-300 border-[#424242] bg-[#171717]',
          },
        ].map((stat, index) => (
          <Link
            key={index}
            href={`/${locale}/studio/tracks?status=${stat.key}`}
            className={`flex items-center gap-2 rounded-lg border p-2.5 transition hover:brightness-125 ${stat.color} ${status === stat.key && stat.key !== 'all' ? 'ring-1 ring-current' : ''}`}
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-black/20">
              {stat.icon}
            </span>
            <span className="min-w-0">
              <strong className="block text-xl leading-none text-white">
                {stat.count}
              </strong>
              <span className="mt-1 block text-[11px] leading-tight">{stat.label}</span>
            </span>
          </Link>
        ))}
      </div>
      <form
        method="get"
        role="search"
        className="flex flex-wrap items-end gap-2 rounded-xl border border-[#424242] bg-[#171717] p-2.5"
      >
        <label className="min-w-0 flex-[2_1_190px] text-xs font-semibold text-[#dedede]">
          {locale === 'ar' ? 'ابحث عن أغنية' : 'Find a track'}
          <input
            name="q"
            type="search"
            maxLength={100}
            defaultValue={q}
            placeholder={
              locale === 'ar' ? 'اسم الأغنية أو الفنان...' : 'Title, artist or ID...'
            }
            className="mt-2 min-h-11 w-full rounded-xl border border-[#424242] bg-[#171717] px-3 text-sm text-white outline-none focus:border-[#424242]"
          />
        </label>
        <label className="min-w-[125px] flex-1 text-xs font-semibold text-[#dedede]">
          {locale === 'ar' ? 'حالة المراجعة' : 'Review status'}
          <select
            name="status"
            defaultValue={status}
            className="mt-2 min-h-11 w-full rounded-xl border border-[#424242] bg-[#171717] px-3 text-sm text-white"
          >
            <option value="all">{locale === 'ar' ? 'كل الحالات' : 'All statuses'}</option>
            <option value="approved">{locale === 'ar' ? 'مقبولة' : 'Approved'}</option>
            <option value="pending">
              {locale === 'ar' ? 'قيد المراجعة' : 'In review'}
            </option>
            <option value="changes">
              {locale === 'ar' ? 'تحتاج تعديلات' : 'Needs changes'}
            </option>
            <option value="rejected">{locale === 'ar' ? 'مرفوضة' : 'Rejected'}</option>
            <option value="draft">{locale === 'ar' ? 'مسودات' : 'Drafts'}</option>
            <option value="unpublished">
              {locale === 'ar' ? 'غير منشورة' : 'Unpublished'}
            </option>
          </select>
        </label>
        <label className="min-w-[125px] flex-1 text-xs font-semibold text-[#dedede]">
          {locale === 'ar' ? 'الترتيب' : 'Sort'}
          <select
            name="sort"
            defaultValue={sort}
            className="mt-2 min-h-11 w-full rounded-xl border border-[#424242] bg-[#171717] px-3 text-sm text-white"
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
          className="min-h-11 rounded-xl border border-[#424242] bg-[#303030] px-5 text-sm font-bold text-white hover:bg-[#303030]"
        >
          {locale === 'ar' ? 'تطبيق' : 'Apply'}
        </button>
      </form>
      {data.tracks.length > 0 ? (
        <p className="text-xs text-[#dedede]">
          {locale === 'ar'
            ? `عرض ${filteredTracks.length} من ${data.tracks.length} أغنية`
            : `Showing ${filteredTracks.length} of ${data.tracks.length} tracks`}
        </p>
      ) : null}
      {data.tracks.length === 0 ? (
        <EmptyState
          title={t('studio.noTracks')}
          action={
            <ButtonLink href={`/${locale}/studio/tracks/new`} size="sm">
              {t('studio.uploadTrack')}
            </ButtonLink>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#424242] bg-[#171717]">
          {filteredTracks.length === 0 ? (
            <div className="rounded-xl border border-[#424242] bg-[#202020] p-6 text-center text-sm text-[#dedede]">
              {locale === 'ar'
                ? 'لا توجد أغاني مطابقة. غيّر الفلاتر وجرب مرة أخرى.'
                : 'No tracks match these filters. Try a different search.'}
            </div>
          ) : null}
          {filteredTracks.map((track) => (
            <article
              key={track.id}
              className="border-b border-[#424242] transition-colors last:border-b-0 hover:bg-[#171717]"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-3">
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-[#424242] bg-[#202020]">
                  {track.artwork?.url ? (
                    <img
                      src={track.artwork.url}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-cyan-300">
                      <Music2 size={20} />
                    </span>
                  )}
                </div>
                <Link
                  href={`/${locale}/tracks/${track.id}-${track.slug}`}
                  className="min-w-[130px] flex-[1_1_180px]"
                >
                  <p
                    dir="auto"
                    className="truncate text-sm font-semibold text-white hover:text-cyan-300 hover:underline"
                  >
                    {track.title}
                  </p>
                  <p className="text-xs text-muted">
                    {track.artist?.name} · {formatDate(track.updatedAt, locale)} ·{' '}
                    {track.visibility}
                  </p>
                </Link>

                <span
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[11px] font-bold ${track.reviewStatus === 'approved' ? 'border-emerald-700 bg-emerald-950/50 text-emerald-300' : track.reviewStatus === 'rejected' || track.reviewStatus === 'changes_requested' ? 'border-rose-700 bg-rose-950/50 text-rose-300' : ['pending_review', 'ready_for_review'].includes(track.reviewStatus) ? 'border-amber-700 bg-amber-950/50 text-amber-300' : 'border-[#424242] bg-[#202020] text-slate-300'}`}
                >
                  <span aria-hidden="true">
                    {track.reviewStatus === 'approved'
                      ? '✓'
                      : ['rejected', 'changes_requested'].includes(track.reviewStatus)
                        ? '!'
                        : '◷'}
                  </span>
                  {t(`studio.status.${track.reviewStatus}`)}
                </span>
                <span className="whitespace-nowrap rounded-full border border-[#424242] bg-[#202020] px-2.5 py-1 text-[10px] font-medium text-[#dedede]">
                  {t(`studio.publish.${track.publishStatus}`)}
                </span>
                <span className="whitespace-nowrap text-xs tabular-nums text-[#dedede]">
                  {formatNumber(track.qualifiedPlays, locale)} {t('common.plays')}
                </span>
              </div>
              <details className="group/details px-3 pb-1.5 sm:px-3">
                <summary className="flex min-h-7 cursor-pointer list-none items-center justify-between rounded-md px-2 text-xs font-bold text-[#dedede] transition hover:bg-[#202020] [&::-webkit-details-marker]:hidden">
                  <span>
                    {locale === 'ar' ? 'التفاصيل والإجراءات' : 'Details & actions'}
                  </span>
                  <ChevronDown
                    size={16}
                    className="transition-transform group-open/details:rotate-180"
                  />
                </summary>
                <div className="mt-2 space-y-3 rounded-xl border border-[#424242] bg-[#171717] p-3">
                  <div
                    className={`w-full rounded-xl border px-4 py-3 text-xs leading-6 ${
                      track.reviewStatus === 'changes_requested' ||
                      track.reviewStatus === 'rejected'
                        ? 'border-[#755345] bg-[#202020] text-[#f0c9ae]'
                        : track.reviewStatus === 'approved'
                          ? 'border-[#356658] bg-[#202020] text-[#dedede]'
                          : 'border-[#424242] bg-[#202020] text-[#dedede]'
                    }`}
                    role="status"
                  >
                    <strong className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide">
                      {locale === 'ar' ? 'الخطوة التالية' : 'Next step'}
                    </strong>
                    {track.reviewStatus === 'changes_requested'
                      ? locale === 'ar'
                        ? 'المراجع طلب تعديلات. راجع طلبات الكلمات أو الغلاف إن وُجدت، ثم أعد إرسال الأغنية للمراجعة.'
                        : 'Changes were requested. Review any lyrics or artwork requests below, then resubmit the track for review.'
                      : track.reviewStatus === 'rejected'
                        ? locale === 'ar'
                          ? 'تم رفض الأغنية. لو عندك معلومات أو حقوق إضافية، تقدر تقدم اعتراضًا من القسم الموجود أسفل الأغنية.'
                          : 'This track was rejected. If you have supporting details or rights information, you can submit an appeal below.'
                        : track.reviewStatus === 'approved'
                          ? track.publishStatus === 'scheduled'
                            ? locale === 'ar'
                              ? 'تمت الموافقة، وسيتم نشر الأغنية في موعد الإصدار المحدد.'
                              : 'Approved. The track is scheduled for its release date.'
                            : track.publishStatus === 'available_private'
                              ? locale === 'ar'
                                ? 'تمت الموافقة، والأغنية متاحة بشكل خاص.'
                                : 'Approved. Your track is available privately.'
                              : locale === 'ar'
                                ? 'تمت الموافقة على الأغنية. تقدر تتابع انتشارها وتحليلاتها.'
                                : 'Approved. You can follow your plays and performance.'
                          : track.reviewStatus === 'pending_review'
                            ? locale === 'ar'
                              ? 'الأغنية اتبعتت للفريق وهي قيد المراجعة. مش محتاج تعيد إرسالها.'
                              : 'The track is queued for review. No need to submit it again.'
                            : track.reviewStatus === 'ready_for_review'
                              ? locale === 'ar'
                                ? 'الأغنية جاهزة للإرسال. اضغط زر إرسال للمراجعة الموجود أسفلها.'
                                : 'The track is ready. Use the submit-for-review button below.'
                              : locale === 'ar'
                                ? 'الأغنية لسه مسودة. راجع البيانات ثم أرسلها للمراجعة.'
                                : 'This track is still a draft. Check the details before submitting.'}
                  </div>
                  {!demoMode ? (
                    <details className="group w-full rounded-xl border border-[#424242] bg-[#171717] p-3 open:border-[#424242]">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[#dedede] marker:hidden">
                        <span>
                          {locale === 'ar'
                            ? 'الكلمات والغلاف · عرض وإدارة الطلبات'
                            : 'Lyrics & cover artwork · View and manage requests'}
                        </span>
                        <span className="text-muted group-open:rotate-180">⌄</span>
                      </summary>
                      <div className="mt-3 space-y-3">
                        <div className="flex flex-wrap gap-2">
                          {(['srt', 'lyrics_text', 'artwork'] as const).map((kind) => {
                            const latest = changeRequests?.find(
                              (request) =>
                                request.track_id === track.id &&
                                request.change_type === kind,
                            );
                            return (
                              <span
                                key={kind}
                                className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-muted"
                              >
                                {kind === 'srt'
                                  ? 'SRT lyrics'
                                  : kind === 'lyrics_text'
                                    ? 'Pasted lyrics'
                                    : 'Cover artwork'}
                                :{' '}
                                <strong
                                  className={
                                    latest?.status === 'approved'
                                      ? 'text-emerald-300'
                                      : latest?.status === 'pending'
                                        ? 'text-amber-300'
                                        : latest?.status === 'rejected'
                                          ? 'text-rose-300'
                                          : 'text-muted'
                                  }
                                >
                                  {latest?.status ?? 'Not submitted'}
                                </strong>
                              </span>
                            );
                          })}
                        </div>
                        <TrackChangeUploader
                          trackId={track.id}
                          hasApprovedSrt={Boolean(
                            approvedLyrics?.find((item) => item.id === track.id)
                              ?.synced_lyrics_srt,
                          )}
                        />
                      </div>
                    </details>
                  ) : null}
                  {(() => {
                    const suggestion = privateMusicTags?.find(
                      (item) => item.track_id === track.id,
                    )?.suggestion as
                      | {
                          source?: string;
                          genreSlug?: string;
                          moodSlugs?: string[];
                          confidence?: number;
                          evidenceCount?: number;
                        }
                      | null
                      | undefined;
                    if (
                      demoMode ||
                      track.publishStatus !== 'unpublished' ||
                      !['draft', 'ready_for_review', 'changes_requested'].includes(
                        track.reviewStatus,
                      ) ||
                      !suggestion ||
                      ![
                        'artist-reviewed-local-model-v1',
                        'artist-reviewed-acoustic-model-v2',
                      ].includes(suggestion.source ?? '') ||
                      typeof suggestion.genreSlug !== 'string' ||
                      !Array.isArray(suggestion.moodSlugs) ||
                      typeof suggestion.confidence !== 'number' ||
                      typeof suggestion.evidenceCount !== 'number'
                    )
                      return null;
                    return (
                      <ReviewMusicTags
                        trackId={track.id}
                        locale={locale}
                        proposal={{
                          source: suggestion.source!,
                          genreSlug: suggestion.genreSlug,
                          moodSlugs: suggestion.moodSlugs,
                          confidence: suggestion.confidence,
                          evidenceCount: suggestion.evidenceCount,
                        }}
                      />
                    );
                  })()}
                  {['rejected', 'changes_requested'].includes(track.reviewStatus) &&
                  !demoMode ? (
                    <TrackReviewAppeal
                      trackId={track.id}
                      locale={locale}
                      existingStatus={
                        recentAppeals?.find((appeal) => appeal.track_id === track.id)
                          ?.status
                      }
                    />
                  ) : null}
                  {!demoMode ? (
                    <OfflineRightsConsent
                      trackId={track.id}
                      locale={locale}
                      initiallyAllowed={Boolean(
                        offlinePermissions?.find((entry) => entry.track_id === track.id)
                          ?.allowed,
                      )}
                    />
                  ) : null}
                  <StudioTrackActions
                    trackId={track.id}
                    canSubmit={[
                      'draft',
                      'changes_requested',
                      'ready_for_review',
                    ].includes(track.reviewStatus)}
                  />
                </div>
              </details>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
