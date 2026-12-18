/** Local compiler/test fallback. Never impersonate a deployed Worker context. */
export function getCloudflareContext(): never {
  throw new Error(
    'Cloudflare Worker context is unavailable outside the deployed runtime',
  );
}
