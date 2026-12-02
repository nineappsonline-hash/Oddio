/**
 * The Vercel build does not install the OpenNext adapter.
 * Next's webpack configuration aliases @opennextjs/cloudflare here on Vercel.
 * Native bindings are available only on a Cloudflare Worker deployment.
 */
export function getCloudflareContext(): never {
  throw new Error('Cloudflare R2 bindings are not available on this host.');
}
