import { defineConfig, type Plugin } from 'vite';
import vinext from 'vinext';
import { cloudflare } from '@cloudflare/vite-plugin';

// Diagnostic-only instrumentation: never changes emitted code or production behavior.
function oddioBuildProgress(): Plugin {
  let count = 0;
  let lastModule = '';
  let lastProgress = Date.now();
  let timer: ReturnType<typeof setInterval> | undefined;
  return {
    name: 'oddio-build-progress',
    apply: 'build',
    buildStart() {
      if (process.env.ODDIO_BUILD_DIAGNOSTICS !== '1') return;
      count = 0;
      lastModule = '';
      lastProgress = Date.now();
      timer = setInterval(() => {
        console.log('[oddio-vinext-progress]', {
          environment: this.environment?.name ?? 'unknown',
          transformed: count,
          idleSeconds: Math.round((Date.now() - lastProgress) / 1000),
          lastModule: lastModule.slice(-200),
          rssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
          heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        });
      }, 15_000);
      timer.unref?.();
    },
    transform(_code, id) {
      if (process.env.ODDIO_BUILD_DIAGNOSTICS !== '1') return;
      count++;
      lastModule = id;
      lastProgress = Date.now();
      if (count % 100 === 0) {
        console.log('[oddio-vinext-transform]', this.environment?.name ?? 'unknown', count, id.slice(-170));
      }
    },
    closeBundle() {
      if (timer) clearInterval(timer);
    },
  };
}

export default defineConfig({
  plugins: [
    oddioBuildProgress(),
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: 'rsc',
        childEnvironments: ['ssr'],
      },
    }),
  ],
});
