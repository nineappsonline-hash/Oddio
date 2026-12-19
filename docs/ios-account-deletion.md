# iOS account deletion release gate

Account creation is already supported. Do not submit the app until a working in-app deletion flow is available.

## Implementation requirements

- Authenticate and reauthenticate the current account before accepting deletion. Never accept a target user ID from the client.
- Confirm permanent deletion explicitly in both Arabic and English. Do not substitute sign-out or deactivation.
- Audit every foreign key and storage object referencing the user, artist, tracks, albums, podcast shows and episodes, collaborative playlists, notifications, playback history and analytics.
- Establish the published artist content and collaborator ownership policy before destructive operations. Preserve other users' independently owned content.
- Use a durable, idempotent deletion job with service-side authorization, retryable storage cleanup, session revocation and an auditable completion state. Do not expose service credentials to iOS.
- Remove account data except documented legitimate retention obligations; anonymize retained aggregate statistics where appropriate.
- Revoke external identity-provider tokens when applicable. Clear local sessions, queue, artwork and private screen state after acceptance.
- Test with synthetic listener and artist accounts in isolated staging, including repeated requests, partial failure, unauthorized access, and storage cleanup.
- Review privacy policy, manifest and App Store privacy answers against the actual deployed data inventory.

## Current status

The authenticated request endpoint exists but remains disabled. Database deletion and storage cleanup are fixture-only; real provider deletion, creator ownership policy, complete retention audit and session revocation remain release blockers. The draft privacy manifest is now registered in Xcode target resources; CI must verify packaging before signing. No production deletion or migration has been authorized.

## Inventory validation (December 1, 2026)

- The database inventory response now passes strict schema and request-ID checks before it can be classified.
- Invalid/missing asset collections, unexpected fields, negative review counts, invalid UUIDs, and a mismatched request are rejected without approving any operation.
- Pure regression tests cover listener-only, creator-owned, shared-media, artwork and missing/invalid-inventory cases; the backend CI workflow is configured to run them.
- **Not release-ready:** this adds a preflight safety check only. The deletion executor remains denied; no real user, account, or media deletion is enabled.

## Deletion request visibility and operational gate

- The authenticated iOS status endpoint returns only the current account's known deletion state: pending, processing, failed or completed; the response has no target-user selector.
- iOS displays a localized status message. A pending request is explicitly not described as completed.
- The UI availability flag remains disabled independently of the legacy ACCOUNT_DELETION_ENABLED setting. The POST endpoint additionally requires ACCOUNT_DELETION_EXECUTOR_APPROVED=true; do not set this flag on production until a reviewed, tested executor and storage cleanup exist.
- The development API smoke suite now asserts that deletion cannot be requested in demo mode; CI includes the status allowlist test.
- These are code-level changes only; CI and real-device acceptance results still need verification.

## December 1 hardening and build gate

- The POST handler is now hard-disabled in source code; changing `ACCOUNT_DELETION_ENABLED` or `ACCOUNT_DELETION_EXECUTOR_APPROVED` cannot enqueue a real deletion. Re-enabling requires a reviewed implementation with storage cleanup, identity revocation and retention-policy verification.
- Read-only inventory validation now requires explicit `shared` evidence for each audio asset and podcast episode; missing or malformed ownership evidence fails closed.
- The iOS preview Vercel build at commit `a9f0a8f` failed during `npm ci` because the repository lockfile omitted Capacitor workspace dependencies. The new branch-scoped `ios-lockfile-sync.yml` workflow regenerates the lockfile with lifecycle scripts disabled, checks a frozen install, then commits only the lockfile if needed.
- The lockfile workflow and Vercel/CI results are pending verification. Do not interpret these changes as App Store acceptance or permission to deploy account deletion.
