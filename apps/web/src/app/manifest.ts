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
        // Fully opaque, validated icons created from the official Oddio mark.
        src: '/oddio-home-icon-v3.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  };
}
