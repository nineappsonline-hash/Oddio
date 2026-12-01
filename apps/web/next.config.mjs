/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Isolate iOS demo/staging builds from Webpack worker hangs seen in CI/Vercel.
  // The normal production configuration remains unchanged (2 CPUs, worker enabled).
  experimental: {
    webpackMemoryOptimizations: true,
    cpus: process.env.DEMO_MODE === 'true' ? 1 : 2,
    ...(process.env.DEMO_MODE === 'true' ? { webpackBuildWorker: false } : {}),
  },
  transpilePackages: [
    '@ai-music/contracts',
    '@ai-music/db',
    '@ai-music/audio',
    '@ai-music/ui',
  ],
  eslint: {
    ignoreDuringBuilds: false,
  },
  typedRoutes: false,
  async headers() {
    return [
      {
        source: '/genres/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/oddio-gradient-play-logo.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/api/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        source: '/audio/:path*',
        headers: [
          { key: 'Accept-Ranges', value: 'bytes' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ],
      },
    ];
  },
};

export default nextConfig;
