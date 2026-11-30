# Oddio iOS foundation

This branch establishes an isolated Capacitor iOS shell, not a release-ready app.
Bundle identifier proposal: online.oddio.app (verify availability before signing).
The existing Next.js server remains on Vercel; its server routes cannot be bundled as static assets. Extract a client-only mobile entry point using shared UI/audio/contracts packages and explicit HTTPS API calls. Do not ship a remote website wrapper or embed service-role credentials.

## Build
Use a standard GitHub-hosted macOS runner for unsigned simulator builds only. Keep workflow manual, with a time limit and short artifact retention. No paid runner or signing credentials are required for this stage.
The placeholder must be replaced before distribution.

## Next milestones
- Audit server/client boundaries, authentication and audio state.
- Reuse responsive UI in a bundled client application.
- Integrate Swift AVPlayer, AVAudioSession and MPRemoteCommandCenter, with native queue and playback events.
- Validate background transitions, qualified plays, interruptions and real-device behavior.
- Configure signing, privacy declarations, universal links and App Store submission later.
