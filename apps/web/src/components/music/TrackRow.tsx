'use client';

import Link from 'next/link';
import { ListPlus, Pause, Play } from 'lucide-react';
import type { CatalogTrack } from '@/lib/data/queries';
import { usePlayer } from '@/lib/player-store';
import { useT } from '@/i18n/use-translator';
import { Artwork } from '@/components/ui/Artwork';
import { LikeButton } from '@/components/community/LikeButton';
import { useToast } from '@/components/providers/ToastProvider';
import { Equalizer } from '@/components/visuals/Equalizer';
import { TrackDuration } from '@/components/music/TrackDuration';
import { ScrollingTrackTitle } from '@/components/music/ScrollingTrackTitle';
import { cn, formatNumber } from '@/lib/utils';
import { ListenCount } from '@/components/ui/ListenCount';
import type { Locale } from '@ai-music/contracts';

export function TrackRow({
  track,
  queue,
  index,
  locale,
  showArtist = true,
  rank,
}: {
  track: CatalogTrack;
  queue?: CatalogTrack[];
  index?: number;
  locale: Locale;
  showArtist?: boolean;
  rank?: number;
}) {
  const t = useT();
  const { toast } = useToast();
  const play = usePlayer((state) => state.play);
  const toggle = usePlayer((state) => state.toggle);
  const addToQueue = usePlayer((state) => state.addToQueue);
  const isCurrent = usePlayer((state) => state.track?.id === track.id);
  const isPlaying = usePlayer((state) => state.track?.id === track.id && state.isPlaying);
  const active = isCurrent && isPlaying;

  function onPlay() {
    if (isCurrent) toggle();
    else play(track, queue ?? []);
  }

  return (
    <div
      dir="ltr"
      className={cn(
        'oddio-track-row-lazy group relative grid w-full min-w-0 items-center gap-2 overflow-hidden rounded-xl px-2 py-2 transition-colors duration-200 focus-within:bg-white/[0.065] sm:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] sm:gap-3',
        rank !== undefined
          ? 'grid-cols-[auto_auto_minmax(0,1fr)_auto]'
          : 'grid-cols-[auto_minmax(0,1fr)_auto]',
        isCurrent
          ? 'bg-[linear-gradient(110deg,#12242c_0%,#192b32_55%,#142329_100%)] ring-1 ring-[#38798a] shadow-[0_8px_26px_rgba(8,76,97,0.22)]'
          : 'hover:bg-white/[0.05]',
      )}
    >
      {rank !== undefined ? (
        <span className="w-5 bg-gradient-to-b from-ink to-primary/70 bg-clip-text text-center text-xs font-black tabular-nums text-transparent">
          {rank}
        </span>
      ) : (
        <span className="hidden w-4 text-center text-xs tabular-nums text-muted sm:block">
          {index !== undefined ? index + 1 : ''}
        </span>
      )}
      <button
        type="button"
        onClick={onPlay}
        aria-label={active ? t('common.pause') : t('common.play')}
        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Artwork
          title={track.title}
          url={track.artwork.url}
          accent={track.artwork.accent}
          className="h-11 w-11"
          rounded="rounded-lg"
        />
        <span
          className={cn(
            'absolute inset-0 z-10 m-auto flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white transition',
            active
              ? 'opacity-100'
              : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100',
          )}
        >
          {active ? (
            <Pause className="h-4 w-4" fill="currentColor" />
          ) : (
            <Play className="ms-0.5 h-4 w-4" fill="currentColor" />
          )}
        </span>
        {isCurrent ? (
          <span className="absolute -bottom-1 -end-1 z-20 flex h-4 w-4 items-center justify-center rounded-full bg-primary shadow-glow">
            <Equalizer bars={3} paused={!isPlaying} className="h-2 text-white" />
          </span>
        ) : null}
      </button>
      <div className="min-w-0">
        <span className="flex min-w-0 items-center gap-1.5">
          <div className="min-w-0 flex-1 overflow-hidden">
            <ScrollingTrackTitle
              href={`/${locale}/tracks/${track.id}-${track.slug}`}
              title={track.title}
              active={isCurrent}
              rtl={locale === 'ar'}
            />
          </div>
          {isCurrent ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#3e8091] bg-[#11333f] px-1.5 py-0.5 text-[9px] font-bold text-[#a5d5df] sm:px-2">
              <Equalizer bars={4} paused={!isPlaying} className="h-3 shrink-0" />
              <span className="hidden sm:inline">
                {isPlaying
                  ? locale === 'ar'
                    ? 'شغّال'
                    : 'Playing'
                  : locale === 'ar'
                    ? 'متوقف'
                    : 'Paused'}
              </span>
            </span>
          ) : null}
        </span>
        {showArtist && track.artist ? (
          <Link
            prefetch={false}
            href={`/${locale}/artists/${track.artist.slug}`}
            dir="auto"
            className={cn(
              'block truncate rounded-sm text-xs transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary',
              isCurrent ? 'text-[#bfd0d5]' : 'text-muted',
            )}
          >
            {track.artist.name}
          </Link>
        ) : null}
        <ListenCount
          count={track.qualifiedPlays}
          locale={locale}
          className="mt-1 sm:hidden"
        />
      </div>
      <span className="hidden text-xs text-muted sm:block">
        {formatNumber(track.qualifiedPlays, locale)} {t('common.plays')}
      </span>
      <div className="flex min-w-[58px] shrink-0 items-center justify-end gap-1 justify-self-end">
        <LikeButton
          trackId={track.id}
          initialLiked={track.isLiked}
          initialCount={track.likeCount}
          compact
          className="hidden sm:inline-flex"
        />
        <button
          type="button"
          onClick={() => {
            addToQueue(track);
            toast(t('player.addToQueue'), 'success');
          }}
          aria-label={t('player.addToQueue')}
          className="hidden rounded-full p-2 text-muted transition hover:bg-white/10 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:block"
        >
          <ListPlus className="h-4 w-4" />
        </button>
        <span className="block w-[58px] shrink-0 whitespace-nowrap text-end text-xs tabular-nums text-muted">
          <TrackDuration trackId={track.id} durationMs={track.durationMs} />
        </span>
      </div>
    </div>
  );
}
