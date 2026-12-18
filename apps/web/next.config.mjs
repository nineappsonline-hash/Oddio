import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Preserve the standalone workspace tracing required by OpenNext on Cloudflare.
  ...(process.env.ODDIO_CLOUDFLARE_BUILD === '1'
    ? {
        output: 'standalone',
        outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
      }
    : {}),
  // Restore Cloudflare's previously successful worker / memory settings.
  ...(process.env.ODDIO_CLOUDFLARE_BUILD === '1'
    ? { turbopack: {} }
    : {
        turbopack: {
          resolveAlias: {
            '@opennextjs/cloudflare': './src/lib/storage/cloudflare-context-stub.ts',
          },
        },
        turbopack: {
          resolveAlias: {
            '@opennextjs/cloudflare': './src/lib/storage/cloudflare-context-stub.ts',
          },
        },
        experimental: {
          webpackMemoryOptimizations: true,
          cpus: 2,
          webpackBuildWorker: false,
        },
      }),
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
  // Emit coarse-grained Webpack progress for diagnosed CI and Cloudflare builds.
  // This reveals which compiler phase hangs without changing production output.
  // Cloudflare needs the default Webpack pipeline; avoid custom hooks in production.
  webpack:
    process.env.ODDIO_CLOUDFLARE_BUILD === '1'
      ? undefined
      : function webpack(config, { webpack, isServer }) {
          if (process.env.ODDIO_CLOUDFLARE_BUILD !== '1') {
            config.resolve.alias = {
              ...config.resolve.alias,
              '@opennextjs/cloudflare': fileURLToPath(
                new URL('./src/lib/storage/cloudflare-context-stub.ts', import.meta.url),
              ),
            };
          }
          if (process.env.ODDIO_BUILD_DIAGNOSTICS === '1') {
            // Mark compilation lifecycle hooks so a 65% build stall can be located
            // between finishModules, sealing, optimization and asset emission.
            config.plugins.push({
              apply(compiler) {
                compiler.hooks.compilation.tap('OddioPhaseDiagnostics', (compilation) => {
                  for (const hook of [
                    'finishModules',
                    'seal',
                    'afterSeal',
                    'optimizeDependencies',
                    'afterOptimizeDependencies',
                    'optimizeModules',
                    'afterOptimizeModules',
                    'optimizeChunks',
                    'afterOptimizeChunks',
                    'processAssets',
                  ]) {
                    const target = compilation.hooks[hook];
                    if (target && typeof target.tap === 'function') {
                      target.tap({ name: 'OddioPhaseDiagnostics', stage: -10000 }, () => {
                        console.log(
                          '[oddio-phase]',
                          isServer ? 'server' : 'client',
                          hook,
                          new Date().toISOString(),
                        );
                      });
                    }
                  }
                });
                for (const hook of ['afterCompile', 'emit', 'afterEmit', 'done']) {
                  compiler.hooks[hook].tap('OddioPhaseDiagnostics', () => {
                    console.log(
                      '[oddio-compiler]',
                      isServer ? 'server' : 'client',
                      hook,
                      new Date().toISOString(),
                    );
                  });
                }
              },
            });
            let lastBucket = -1;
            config.plugins.push(
              new webpack.ProgressPlugin((fraction, message, ...details) => {
                const bucket = Math.floor(fraction * 20);
                if (bucket <= lastBucket && fraction < 1) return;
                lastBucket = bucket;
                console.log(
                  '[oddio-webpack]',
                  isServer ? 'server' : 'client',
                  Math.round(fraction * 100) + '%',
                  message,
                  details.slice(0, 2).join(' '),
                );
              }),
            );
          }
          return config;
        },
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
