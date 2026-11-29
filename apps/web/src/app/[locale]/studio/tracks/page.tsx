import Link from 'next/link';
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
import { Badge } from '@/components/ui/Badge';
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
  params, searchParams,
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
  const status = ['all','approved','pending','changes','rejected','draft'].includes(search.status ?? 'all') ? search.status ?? 'all' : 'all';
  const sort = search.sort === 'oldest' ? 'oldest' : 'newest';
  const filteredTracks = data.tracks.filter(track => {
    const match = !q || [track.title, track.id, track.artist?.name ?? ''].some(value => value.toLocaleLowerCase().includes(q.toLocaleLowerCase()));
    const review = track.reviewStatus;
    const inStatus = status === 'all' || (
      status === 'pending' ? ['pending_review','ready_for_review'].includes(review)
      : status === 'changes' ? review === 'changes_requested'
      : review === status
    );
    return match && inStatus;
  }).sort((a,b)=> (sort === 'newest' ? -1 : 1) * (new Date(a.updatedAt).getTime()-new Date(b.updatedAt).getTime()));

  const approvedCount = data.tracks.filter(
    (track) => track.reviewStatus === 'approved',
  ).length;
  const pendingCount = data.tracks.filter((track) =>
    ['pending_review', 'ready_for_review'].includes(track.reviewStatus),
  ).length;
  const rejectedCount = data.tracks.filter(
    (track) => track.reviewStatus === 'rejected',
  ).length;

  return (
    <div className="studio-workspace space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#396170] bg-[linear-gradient(115deg,#1c3e4c,#132730)] p-5 sm:p-6">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.19em] text-[#8ac8d9]">
            {locale === 'ar' ? 'استوديو الفنان' : 'ARTIST STUDIO'}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-white">
            {locale === 'ar' ? 'أغانيك' : 'Your tracks'}
          </h1>
          <p className="mt-1 text-xs text-muted">
            {locale === 'ar'
              ? 'تابع حالة المراجعة والنشر وعدّل تفاصيل كل أغنية بسهولة.'
              : 'Track review, publishing and updates in one place.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted">
            {t('studio.quotaRemaining', {
              remaining: String(data.quota.remaining),
              limit: String(data.quota.dailyLimit),
            })}
          </p>
          <ButtonLink href={`/${locale}/studio/tracks/new`} size="sm">
            {t('studio.uploadTrack')}
          </ButtonLink>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: locale === 'ar' ? 'كل الأغاني' : 'All tracks',
            count: data.tracks.length,
            color: 'text-white',
          },
          {
            label: locale === 'ar' ? 'مقبولة' : 'Approved',
            count: approvedCount,
            color: 'text-emerald-300',
          },
          {
            label: locale === 'ar' ? 'قيد المراجعة' : 'In review',
            count: pendingCount,
            color: 'text-amber-300',
          },
          {
            label: locale === 'ar' ? 'مرفوضة' : 'Rejected',
            count: rejectedCount,
            color: 'text-rose-300',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-[18px] border border-[#355563] bg-[linear-gradient(140deg,#1b3641,#142932)] p-4"
          >
            <p className="text-xs text-muted">{stat.label}</p>
            <p className={`mt-2 text-3xl font-extrabold ${stat.color}`}>{stat.count}</p>
          </div>
        ))}
      </div>
      <form method="get" role="search" className="flex flex-wrap items-end gap-3 rounded-[18px] border border-[#345665] bg-[#152b35] p-4">
        <label className="min-w-0 flex-[2_1_190px] text-xs font-semibold text-[#a4c3ce]">{locale === 'ar' ? 'ابحث عن أغنية' : 'Find a track'}
          <input name="q" type="search" maxLength={100} defaultValue={q} placeholder={locale === 'ar' ? 'اسم الأغنية أو الفنان...' : 'Title, artist or ID...'} className="mt-2 min-h-11 w-full rounded-xl border border-[#456b7a] bg-[#10232c] px-3 text-sm text-white outline-none focus:border-[#8cc9d9]"/>
        </label>
        <label className="min-w-[125px] flex-1 text-xs font-semibold text-[#a4c3ce]">{locale === 'ar' ? 'حالة المراجعة' : 'Review status'}
          <select name="status" defaultValue={status} className="mt-2 min-h-11 w-full rounded-xl border border-[#456b7a] bg-[#10232c] px-3 text-sm text-white">
            <option value="all">{locale === 'ar' ? 'كل الحالات' : 'All statuses'}</option>
            <option value="approved">{locale === 'ar' ? 'مقبولة' : 'Approved'}</option>
            <option value="pending">{locale === 'ar' ? 'قيد المراجعة' : 'In review'}</option>
            <option value="changes">{locale === 'ar' ? 'تحتاج تعديلات' : 'Needs changes'}</option>
            <option value="rejected">{locale === 'ar' ? 'مرفوضة' : 'Rejected'}</option>
            <option value="draft">{locale === 'ar' ? 'مسودات' : 'Drafts'}</option>
          </select>
        </label>
        <label className="min-w-[125px] flex-1 text-xs font-semibold text-[#a4c3ce]">{locale === 'ar' ? 'الترتيب' : 'Sort'}
          <select name="sort" defaultValue={sort} className="mt-2 min-h-11 w-full rounded-xl border border-[#456b7a] bg-[#10232c] px-3 text-sm text-white">
            <option value="newest">{locale === 'ar' ? 'الأحدث أولًا' : 'Newest first'}</option>
            <option value="oldest">{locale === 'ar' ? 'الأقدم أولًا' : 'Oldest first'}</option>
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-xl border border-[#5593a6] bg-[#1b5c73] px-5 text-sm font-bold text-white hover:bg-[#26788f]">{locale === 'ar' ? 'تطبيق' : 'Apply'}</button>
      </form>
      {data.tracks.length > 0 ? <p className="text-xs text-[#8caebb]">{locale === 'ar' ? `عرض ${filteredTracks.length} من ${data.tracks.length} أغنية` : `Showing ${filteredTracks.length} of ${data.tracks.length} tracks`}</p> : null}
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
        <div className="space-y-3">
          {filteredTracks.length === 0 ? <div className="rounded-xl border border-[#385866] bg-[#142b34] p-6 text-center text-sm text-[#a4bfca]">{locale === 'ar' ? 'لا توجد أغاني مطابقة. غيّر الفلاتر وجرب مرة أخرى.' : 'No tracks match these filters. Try a different search.'}</div> : null}
          {filteredTracks.map((track) => (
            <article
              key={track.id}
              className="flex flex-wrap items-center gap-3 rounded-[18px] border border-[#355563] bg-[#182e38] p-4 transition-colors hover:border-[#69a9bb]"
            >
              <Link href={`/${locale}/tracks/${track.id}-${track.slug}`} className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink hover:underline">
                  {track.title}
                </p>
                <p className="text-xs text-muted">
                  {track.artist?.name} · {formatDate(track.updatedAt, locale)} ·{' '}
                  {track.visibility}
                </p>
              </Link>
              <span className="text-[10px] font-bold uppercase tracking-wide text-muted">
                {locale === 'ar' ? 'حالة المراجعة' : 'Review'}
              </span>
              <Badge
                tone={
                  track.reviewStatus === 'approved'
                    ? 'success'
                    : track.reviewStatus === 'rejected'
                      ? 'danger'
                      : track.reviewStatus === 'changes_requested'
                        ? 'warning'
                        : 'neutral'
                }
              >
                {t(`studio.status.${track.reviewStatus}`)}
              </Badge>
              <Badge
                tone={
                  track.publishStatus === 'published'
                    ? 'cyan'
                    : track.publishStatus === 'scheduled'
                      ? 'warning'
                      : 'neutral'
                }
              >
                {t(`studio.publish.${track.publishStatus}`)}
              </Badge>
              <span className="text-xs tabular-nums text-muted">
                {formatNumber(track.qualifiedPlays, locale)} {t('common.plays')}
              </span>
              <div className={`w-full rounded-xl border px-4 py-3 text-xs leading-6 ${
                track.reviewStatus === 'changes_requested' || track.reviewStatus === 'rejected'
                  ? 'border-[#755345] bg-[#342b27] text-[#f0c9ae]'
                  : track.reviewStatus === 'approved'
                    ? 'border-[#356658] bg-[#1b3936] text-[#acdcca]'
                    : 'border-[#3b5c6c] bg-[#172f3b] text-[#b3d5e0]'
              }`} role="status">
                <strong className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide">
                  {locale === 'ar' ? 'الخطوة التالية' : 'Next step'}
                </strong>
                {track.reviewStatus === 'changes_requested'
                  ? (locale === 'ar'
                    ? 'المراجع طلب تعديلات. راجع طلبات الكلمات أو الغلاف إن وُجدت، ثم أعد إرسال الأغنية للمراجعة.'
                    : 'Changes were requested. Review any lyrics or artwork requests below, then resubmit the track for review.')
                  : track.reviewStatus === 'rejected'
                    ? (locale === 'ar'
                      ? 'تم رفض الأغنية. لو عندك معلومات أو حقوق إضافية، تقدر تقدم اعتراضًا من القسم الموجود أسفل الأغنية.'
                      : 'This track was rejected. If you have supporting details or rights information, you can submit an appeal below.')
                    : track.reviewStatus === 'approved'
                      ? (track.publishStatus === 'scheduled'
                        ? (locale === 'ar' ? 'تمت الموافقة، وسيتم نشر الأغنية في موعد الإصدار المحدد.' : 'Approved. The track is scheduled for its release date.')
                        : track.publishStatus === 'available_private'
                          ? (locale === 'ar' ? 'تمت الموافقة، والأغنية متاحة بشكل خاص.' : 'Approved. Your track is available privately.')
                          : (locale === 'ar' ? 'تمت الموافقة على الأغنية. تقدر تتابع انتشارها وتحليلاتها.' : 'Approved. You can follow your plays and performance.'))
                      : track.reviewStatus === 'pending_review'
                        ? (locale === 'ar' ? 'الأغنية اتبعتت للفريق وهي قيد المراجعة. مش محتاج تعيد إرسالها.' : 'The track is queued for review. No need to submit it again.')
                        : track.reviewStatus === 'ready_for_review'
                          ? (locale === 'ar' ? 'الأغنية جاهزة للإرسال. اضغط زر إرسال للمراجعة الموجود أسفلها.' : 'The track is ready. Use the submit-for-review button below.')
                          : (locale === 'ar' ? 'الأغنية لسه مسودة. راجع البيانات ثم أرسلها للمراجعة.' : 'This track is still a draft. Check the details before submitting.')}
              </div>
              {!demoMode ? (
                <details className="group w-full rounded-xl border border-[#345766] bg-[#10252e] p-3 open:border-[#65a1b4]">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[#b0dae5] marker:hidden">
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
                            request.track_id === track.id && request.change_type === kind,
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
                  suggestion?.source !== 'artist-reviewed-local-model-v1' ||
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
                      source: suggestion.source,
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
                    recentAppeals?.find((appeal) => appeal.track_id === track.id)?.status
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
                canSubmit={['draft', 'changes_requested', 'ready_for_review'].includes(
                  track.reviewStatus,
                )}
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
