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
