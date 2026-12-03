import type { MetadataRoute } from 'next';

/** Phase 8 groundwork: installable web identity without caching private audio. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Oddio — AI Music',
    short_name: 'Oddio',
    description: 'Listen to and publish human-reviewed AI music.',
    start_url: '/en',
    scope: '/',
    id: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#101619',
    theme_color: '#101619',
    icons: [
      {
        // The installed app only needs a compact icon, not the 688 KiB master.
        src: '/oddio-home-icon-carbon-v2.png',
        sizes: '96x96',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  };
}
