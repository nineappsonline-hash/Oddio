# Oddio: single-account Cloudflare migration

Status: **infrastructure prepared, Next.js deployment not yet connected**.

## Existing R2 storage (preserve)
Cloudflare account ID: `e427f7ba9a65f7b12d53ce3f60215e2b`.
The existing private buckets are `ai-music-originals` and `ai-music-streaming`.
Do **not** delete, duplicate, change public access, or reupload existing audio.

## Staging infrastructure
- Worker: `oddio-migration-staging`
- workers.dev account subdomain: `oddio-audio`
- Expected staging address: `https://oddio-migration-staging.oddio-audio.workers.dev`
- Wrangler config: `apps/web/wrangler.oddio-account.jsonc`
- Native R2 bindings: `ODDIO_ORIGINALS` → `ai-music-originals`; `ODDIO_STREAMING` → `ai-music-streaming`.
- The first uploaded Worker only exposes a non-sensitive `/health` readiness endpoint and a 503 fallback. It is **not the Next.js app**.
- No custom-domain routes or DNS changes. Do not point `oddio.online` at this Worker.

## Git deployment
Cloudflare's `PUT /builds/repos/connections` request for `nineappsonline-hash/Oddio`
returned `8000008` (“This project is disconnected from your Git account”).
The repository must first be authorized using Cloudflare's GitHub integration
from **this** Cloudflare account. Select branch `cloudflare-migration`.

After authorization, configure Workers Builds with:

- Root directory: `/`
- Build command:

  ```bash
  npm ci && npm install --no-save --no-package-lock @opennextjs/cloudflare@latest wrangler@latest && ODDIO_WRANGLER_CONFIG=oddio-account node scripts/cloudflare-build-env.mjs && ODDIO_CLOUDFLARE_BUILD=1 npm run build --workspace @ai-music/web && cd apps/web && npx opennextjs-cloudflare build --skipNextBuild
  ```

- Deploy command:

  ```bash
  cd apps/web && npx wrangler deploy --config wrangler.oddio-account.jsonc
  ```

- Build variables: `ODDIO_CLOUDFLARE_BUILD=1`, `NEXT_TELEMETRY_DISABLED=1`,
  `DEMO_MODE=true`, `NEXT_PUBLIC_SITE_URL=https://oddio-migration-staging.oddio-audio.workers.dev`.
- Inject actual Oddio `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  as build-time values as needed, without committing them.
- Do not deploy with `DEMO_MODE=false` until Supabase admin credentials have been
  securely configured and all relevant endpoints have passed smoke tests.

**Native audio streaming implemented on this branch:** `streamFromNativeR2`
now handles authorized track and published podcast playback via Cloudflare R2 bindings.
It supports full-body and single-byte Range requests. It only activates with
`R2_NATIVE_BINDINGS=true` in the new account's Worker config. Vercel continues
using the existing signed URLs. **Audio uploads and multipart processing still
need a separate binding-based implementation** before fully secretless R2
migration. All routes still need end-to-end smoke tests on the real app.

## Cutover gates
1. Build + deploy actual Next.js Worker; verify `/en`, `/ar`, podcast, admin,
   catalog and login pages.
2. Verify real Supabase authentication and queries (not demo JSON storage).
3. Refactor and test private audio streams, upload/multipart and podcast access
   through native R2 bindings; validate HTTP Range seeking.
4. Verify **both** `oddio.online` and `www.oddio.online` DNS + TLS after a
   separate domain migration decision. Current zone remains on a different
   Cloudflare account pointing to Vercel. Preserve production until complete.
