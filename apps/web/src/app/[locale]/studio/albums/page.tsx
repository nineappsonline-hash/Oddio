import { redirect } from 'next/navigation';
import type { Locale } from '@ai-music/contracts';
import { getSessionUser } from '@/lib/auth/session';
import { readDb } from '@/lib/data/db';
import { loadDbFromSupabase } from '@/lib/data/supabase-store';
import { demoMode } from '@/lib/env';
import { createTranslator } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/config';
import { buildMetadata } from '@/lib/seo';
import { EmptyState } from '@/components/ui/EmptyState';
import { AlbumCreateForm } from '@/components/studio/StudioForms';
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
    title: t('studio.albums'),
    description: t('studio.subtitle'),
    path: '/studio/albums',
    noindex: true,
  });
}

export default async function StudioAlbumsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) redirect('/en');
  const locale = raw;
  const t = createTranslator(locale);
  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login`);
  if (!user.isArtistManager) redirect(`/${locale}/apply/artist`);
  const db = demoMode ? readDb() : await loadDbFromSupabase();
  const artists = db.artists.filter((artist) => artist.ownerUserId === user.id);
  const artistIds = new Set(artists.map((artist) => artist.id));
  const albums = db.albums.filter((album) => artistIds.has(album.artistId));

  return (
    <div className="studio-workspace space-y-5">
      <header className="rounded-xl border border-[#424242] bg-[#171717] p-3 sm:p-4">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#dedede]">
          YOUR CONTENT / RELEASES
        </p>
        <h2 className="mt-2 text-2xl font-black text-white">
          {locale === 'ar' ? 'الألبومات والإصدارات' : 'Albums & releases'}
        </h2>
        <p className="mt-2 text-xs text-[#dedede]">
          {locale === 'ar'
            ? 'نظّم إصداراتك وأنشئ ألبومات جديدة.'
            : 'Organize your releases and create albums.'}
        </p>
      </header>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(270px,.7fr)]">
        <div>
          {albums.length === 0 ? (
            <EmptyState title={t('studio.noAlbums')} />
          ) : (
            <div className="card divide-y divide-white/[.08] overflow-hidden rounded-xl border border-[#424242] bg-[#202020]">
              {albums.map((album) => {
                const artist = artists.find((item) => item.id === album.artistId);
                return (
                  <div
                    key={album.id}
                    className="flex items-center justify-between gap-3 p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">{album.title}</p>
                      <p className="text-xs text-muted">
                        {artist?.name} · {formatDate(album.releaseAt, locale)} ·{' '}
                        {album.status}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {artists.length > 0 ? (
          <details
            className="rounded-xl border border-[#424242] bg-[#171717] p-3"
            open={albums.length === 0}
          >
            <summary className="cursor-pointer text-sm font-bold text-[#dedede]">
              {locale === 'ar' ? 'إنشاء ألبوم جديد +' : '+ Create a new album'}
            </summary>
            <div className="mt-3">
              <AlbumCreateForm artists={artists} />
            </div>
          </details>
        ) : null}
      </div>
    </div>
  );
}
