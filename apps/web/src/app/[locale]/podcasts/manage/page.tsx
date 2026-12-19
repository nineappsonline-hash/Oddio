import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth/session';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { getPodcastCatalog, isPodcastId } from '@/lib/podcasts/catalog';
import { PodcastPublisher } from '@/components/podcasts/PodcastPublisher';
import { StudioNavigation } from '@/components/studio/StudioNavigation';
import '../../studio/studio-charcoal.css';
import { serviceClient } from '@/lib/data/supabase-store';

export const dynamic = 'force-dynamic';
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : 'en';
  return buildMetadata({
    locale,
    path: '/podcasts/manage',
    noindex: true,
    title: locale === 'ar' ? 'إدارة البودكاست' : 'Podcast Publisher',
    description:
      locale === 'ar'
        ? 'إدارة برامج وحلقات البودكاست على Oddio.'
        : 'Manage and publish Oddio podcast shows and episodes.',
  });
}
export default async function PodcastManagement({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw,
    ar = locale === 'ar';
  const user = await getSessionUser();
  if (!user)
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/podcasts/manage`)}`);
  const staff = user.roles.some((r) => r === 'admin' || r === 'super_admin');
  if (!staff && !user.isArtistManager) redirect(`/${locale}/podcasts`);
  const catalog = await getPodcastCatalog();
  const ready = catalog.categories.every((c) => isPodcastId(c.id));
  const db = ready ? serviceClient() : null;
  const artistResult = db
    ? await (staff
        ? db.from('artists').select('id,name,owner_user_id').limit(250)
        : db
            .from('artists')
            .select('id,name,owner_user_id')
            .in(
              'id',
              user.artistIds.length
                ? user.artistIds
                : ['00000000-0000-0000-0000-000000000000'],
            ))
    : null;
  const artistProfiles = (artistResult?.data ?? [])
    .filter((a) => staff || a.owner_user_id === user.id)
    .map((a) => ({ id: a.id, name: a.name }));
  const ownedShows = catalog.shows.filter(
    (show) => staff || (show.artistId !== null && user.artistIds.includes(show.artistId)),
  );
  const draftResult =
    db && ownedShows.length
      ? await db
          .from('podcast_episodes')
          .select('id,show_id,title,created_at')
          .in(
            'show_id',
            ownedShows.map((show) => show.id),
          )
          .eq('status', 'draft')
          .order('created_at', { ascending: false })
          .limit(10)
      : null;
  const drafts = (draftResult?.data ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    showTitle: ownedShows.find((s) => s.id === d.show_id)?.title ?? '',
  }));
  const statusResult =
    db && ownedShows.length
      ? await db
          .from('podcast_episodes')
          .select('id,show_id,title,status,rejection_reason')
          .in(
            'show_id',
            ownedShows.map((show) => show.id),
          )
          .in('status', ['pending_review', 'rejected'])
          .order('created_at', { ascending: false })
          .limit(30)
      : null;
  const pending = (statusResult?.data ?? []).map((e) => ({
    id: e.id,
    title: e.title,
    showTitle: ownedShows.find((s) => s.id === e.show_id)?.title ?? '',
    status: e.status,
    reason: e.rejection_reason,
  }));
  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="oddio-compact-workspace studio-shell studio-charcoal min-w-0 rounded-[20px] border border-[#303030] bg-[#101010] p-4 text-white sm:p-6"
    >
      <header className="studio-charcoal-header mb-7 flex flex-wrap items-center justify-between gap-4 border-b border-[#343434] pb-5">
        <div>
          <p className="text-[11px] font-bold tracking-[.16em] text-[#aaa]">
            ODDIO / ARTIST STUDIO
          </p>
          <h1 className="mt-2 text-[30px] font-extrabold tracking-tight sm:text-[38px]">
            {ar ? 'استوديو البودكاست' : 'Podcast Studio'}
          </h1>
        </div>
        <Link
          href={`/${locale}/studio`}
          className="studio-charcoal-primary inline-flex min-h-11 items-center rounded-xl px-5 text-sm font-bold"
        >
          {ar ? 'العودة للاستوديو' : 'Studio overview'}
        </Link>
      </header>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[215px_minmax(0,1fr)] xl:gap-7">
        <div className="min-w-0 lg:sticky lg:top-24">
          <StudioNavigation locale={locale} />
        </div>
        <main id="studio-content" className="studio-console-content min-w-0 space-y-5">
          <div className="studio-podcasts-workspace space-y-5">
            <header className="border-b border-[#353535] pb-4">
              <p className="text-[11px] font-bold tracking-[.16em] text-[#aaa]">
                {ar ? 'إدارة المحتوى' : 'YOUR CONTENT'}
              </p>
              <h2 className="mt-2 text-2xl font-extrabold">
                {ar ? 'برامجك وحلقاتك' : 'Your podcasts & episodes'}
              </h2>
              <p className="mt-2 text-sm text-[#bbb]">
                {ar
                  ? 'أنشئ سلاسل البودكاست، وارفع الحلقات وتابع مراجعتها.'
                  : 'Create podcast series, upload episodes, and manage their review status.'}
              </p>
            </header>
            {ready && !artistProfiles.length ? (
              <div className="space-y-3 rounded-2xl border border-[#416a7b] bg-[#193641] p-4">
                <h2 className="text-lg font-bold text-white">
                  {ar ? 'أنشئ ملف فنان أولًا' : 'Create your artist profile first'}
                </h2>
                <p className="max-w-2xl text-sm leading-7 text-[#b2d0da]">
                  {ar
                    ? 'علشان تضيف سلسلة بودكاست، لازم يكون ليك حساب فنان معتمد. أنشئ ملف الفنان أو كمل اعتماده وبعدين ارجع هنا.'
                    : 'To create podcast series, you need an approved artist profile. Create or complete your artist profile, then return here to publish your series.'}
                </p>
                <Link
                  href={`/${locale}/studio/artists/new`}
                  className="inline-flex min-h-11 items-center rounded-xl bg-[#1c6077] px-5 text-sm font-bold text-white hover:brightness-110"
                >
                  {ar ? 'إنشاء ملف فنان' : 'Create artist profile'} →
                </Link>
              </div>
            ) : null}
            {ready && artistProfiles.length ? (
              <PodcastPublisher
                locale={locale}
                categories={catalog.categories}
                shows={ownedShows}
                artists={artistProfiles}
                drafts={drafts}
                pending={pending}
              />
            ) : !ready ? (
              <div
                role="alert"
                className="rounded-2xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm leading-8 text-amber-100"
              >
                {ar
                  ? 'قاعدة بيانات البودكاست لسه محتاجة Migration: supabase/migrations/20261116010000_podcast_catalog.sql. التصنيفات ظاهرة للزوار، لكن النشر مش متاح قبل تنفيذها.'
                  : 'The podcast database migration has not been applied yet. Public categories are visible, but publishing is disabled until supabase/migrations/20261116010000_podcast_catalog.sql is applied.'}
              </div>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}
