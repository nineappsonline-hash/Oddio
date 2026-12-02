/**
 * Type declarations for the optional OpenNext adapter used by Cloudflare builds.
 * Vercel aliases this import to a stub, so no Cloudflare package is required there.
 */
declare module '@opennextjs/cloudflare' {
  export function getCloudflareContext(): { env: Record<string, unknown> };
}
