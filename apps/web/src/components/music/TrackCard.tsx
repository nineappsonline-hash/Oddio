'use client';

import Link from 'next/link';
import type { CatalogTrack } from '@/lib/data/queries';
import { Artwork } from '@/components/ui/Artwork';
import { AutoScrollTitle } from '@/components/ui/AutoScrollTitle';
import { PlayButton } from '@/components/player/PlayButton';
import { Equalizer } from '@/components/visuals/Equalizer';
import { usePlayer } from '@/lib/player-store';
import { useLocale, useT } from '@/i18n/use-translator';
import { cn } from '@/lib/utils';
import { ListenCount } from '@/components/ui/ListenCount';

export function TrackCard({
  track,
  queue,
}: {
  track: CatalogTrack;
  queue?: CatalogTrack[];
}) {
  const t = useT();
  const locale = useLocale();
  const isCurrent = usePlayer((state) => state.track?.id === track.id);
  // Only the currently selected card needs play/pause updates.
  // Other cards should not re-render every time player state changes.
  const isPlaying = usePlayer((state) => state.track?.id === track.id && state.isPlaying);

  return (
    <article
      data-playback-state={isCurrent ? (isPlaying ? 'playing' : 'paused') : undefined}
      className={cn(
        'group card relative min-w-0 overflow-hidden p-2 transition-colors duration-200 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20',
        isCurrent && 'border-cyan/70 bg-raised/40 ring-1 ring-cyan/40',
      )}
    >
      <div className="art-frame relative rounded-xl">
        <Artwork
          title={track.title}
          url={track.artwork.url}
          accent={track.artwork.accent}
          className="aspect-square w-full"
          rounded="rounded-xl"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/0 to-black/0 opacity-70" />
        {isCurrent ? (
          <span className="absolute start-2 top-2 z-20 inline-flex items-center gap-1.5 rounded-full border border-cyan/50 bg-background/95 px-2 py-1 text-xs font-semibold text-ink">
            <Equalizer bars={3} paused={!isPlaying} className="h-2.5 text-primary" />
            {isPlaying ? t('player.live') : t('player.paused')}
          </span>
        ) : null}
        <div className="absolute bottom-2 end-2">
          <PlayButton
            track={track}
            queue={queue}
            size="sm"
            className="oddio-card-play ring-1 ring-white/15"
          />
        </div>
      </div>
      <div className="mt-2 space-y-0.5 px-0.5">
        <Link
          prefetch={false}
          href={`/${locale}/tracks/${track.id}-${track.slug}`}
          className="block min-w-0 rounded-sm text-sm font-semibold leading-snug text-ink transition group-hover:text-cyan focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <AutoScrollTitle text={track.title} lines={1} />
        </Link>
        {track.artist ? (
          <Link
            prefetch={false}
            href={`/${locale}/artists/${track.artist.slug}`}
            className="block truncate rounded-sm text-sm leading-relaxed text-muted transition hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {track.artist.name}
          </Link>
        ) : null}
        <ListenCount
          count={track.qualifiedPlays}
          locale={locale}
          className="mt-2 !text-[13px]"
        />
      </div>
    </article>
  );
}
