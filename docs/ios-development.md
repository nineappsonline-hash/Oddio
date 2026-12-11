# Oddio iOS development

The active app is `apps/ios`: a bundled Capacitor client with a native Swift AVPlayer bridge, background audio configuration, lock-screen controls, Arabic/English UI, accounts, search, discovery, library and podcasts. `mobile/ios` is an older WebView scaffold and is not the app to build. The backend remains the real `https://oddio.online` service.

## Physical iPhone package

Run **Oddio iPhone IPA** in GitHub Actions or `bash apps/ios/native/build-device.sh` on a Mac with Xcode and Node.js 22. The independent mobile lockfile is installed with `npm ci`. The build produces `Oddio-unsigned.ipa` and a SHA-256 checksum, verifies iPhoneOS/ARM64 and the privacy manifest, and rejects test-backend configuration. No Apple account credentials are used by this build.

An unsigned IPA must be signed before installation. For a free Apple account, follow [the Arabic installation guide](ios-install-ar.md) using Sideloadly on Windows or macOS; personal signing needs renewal every seven days. Downloading the IPA in Safari alone does not install it. Simulator artifacts cannot run on physical iPhones.

## Remaining release acceptance

- Verify actual playback, lock-screen controls, interruptions, headphone/Bluetooth changes and recovery on a physical iPhone. A compiled package and policy tests do not establish runtime acceptance.
- Complete and validate real server-side account deletion before public store distribution; it remains disabled.
- Configure distribution signing, universal-link association and App Store privacy declarations when preparing a public release. This build does not upload to TestFlight or the App Store.

## Build investigation, December 3, 2026

Run [46694105798](https://github.com/nineappsonline-hash/Oddio/actions/runs/46694105798) successfully compiled the simulator app. Its smoke step failed because the simulator did not finish booting within 240 seconds, before app launch. The separate Swift policy job failed because `setup-swift@v2` does not support the `ubuntu-latest` runner's Ubuntu 26.04 image. Swift workflows now use Ubuntu 24.04 explicitly. The physical-device build uses Xcode's installed Swift and does not require simulator boot.

The entries below record earlier implementation and verification history; their pending-build statements describe those earlier sessions.

### Confirmed physical-device build

[Run 47010777516](https://github.com/nineappsonline-hash/Oddio/actions/runs/47010777516) passed all 25 Node tests, five Python package-validation tests and the complete standalone Swift policy assertions, then successfully compiled the Release iPhoneOS app with Xcode. The generated IPA passed ARM64/platform, production configuration and privacy-resource validation. [Download the build artifact](https://github.com/nineappsonline-hash/Oddio/actions/runs/47010777516/artifacts/15675535475); artifact retention is 14 days. SHA-256 of `Oddio-unsigned.ipa`: `40ca256053cd285b17bb74eadfd781908f165173c84f53c1ffad1cf43b4c6208`. Physical-device installation and audio acceptance remain unverified.

## Independent iOS dependencies and web CI (December 1, 2026)

The web monorepo now explicitly includes `apps/web` instead of the wildcard `apps/*` in both root `package.json` and `package-lock.json`. This keeps the native Capacitor app in `apps/ios`, but prevents Vercel's frozen `npm ci` from treating unlisted native packages as web dependencies.

- Web: install and build from the repository root using the root lockfile.
- iOS: install from `apps/ios`, build its bundled JavaScript with `npm run build`, then use Capacitor/Xcode on macOS to build the native app.
- `.github/workflows/ios-lockfile-sync.yml` now verifies this isolation and both install paths; despite its historical filename it no longer writes to GitHub.
- The previous Vercel preview failed because the old wildcard workspaces included the untracked Capacitor dependency tree. Success of the new preview and iPhone simulator still needs confirmation.

## Native playback reliability follow-up

- Retry classification now treats an explicit HTTP response as authoritative. Temporary HTTP statuses (408, 429, 500, 502, 503, 504) retry; 401, 403, 404, 410 and other nonlisted HTTP responses do not retry even when a timeout/network error is attached.
- Native Swift regression assertions now cover refusal vs network outage and ensure an unplayable final track or single-item queue does not loop indefinitely.
- A local Swift smoke of the retry classification passed six assertions on Linux. It is not a substitute for macOS/iPhone simulator or on-device AVPlayer testing; GitHub Actions and current Vercel builds are not yet confirmed successful.

## Stale native callback and interruption safety
- AVPlayer item-failure notifications and asynchronous KVO failure callbacks now validate both the playback generation and the exact current AVPlayerItem. A delayed event from a replaced track cannot skip or fail the new track.
- Native policy assertions cover headphone removal/explicit user pause during an interruption, duplicate interruption notifications, and refusal to auto-resume after user intent was cancelled.
- These changes have been committed to the iOS development branch. They still require macOS simulator CI and physical-device audio-route/lock-screen acceptance before App Store submission.

## Lock-screen and headset command correctness
- MediaPlayer remote command handlers now run with main-thread-confined playback state and return the actual command outcome; invalid/no-track actions are not incorrectly acknowledged as successful.
- Play/pause/toggle, seek and next/previous check the current player state. A shared Swift queue policy disables inapplicable controls during interruptions, loading or an empty queue.
- Standalone Swift assertions cover ready, interrupted, empty and loading queue states.
- iPhone/simulator acceptance is still required: lock the screen while playing, pause/resume from Control Center and Bluetooth headset, test changing tracks mid-buffer, unplug headphones and receive a call. These tests have been added in source but no simulator success is claimed.

## Queue identity and shuffle integrity
- Native `setQueue` now removes repeated track IDs while preserving the first appearance. This prevents a mismatch between queue indices, lock-screen next/previous state and the deduplicating dictionary used when toggling shuffle.
- Swift policy tests cover repeated IDs, an empty queue, and the ability to shuffle the resulting unique tracks without losing the selected song.
- The change is committed but has not yet been verified by a fresh macOS simulator run.

## Playback telemetry and queue consistency
- Fixed the iOS playback telemetry transport retry path: URLSession failures without an HTTP response now pass a nil HTTP status, so transient offline/timeout errors can retry. Explicit HTTP denials still do not retry.
- Added Swift regression assertions covering nil status and HTTP refusal classification.
- Extracted the JavaScript queue-window policy into `apps/ios/www/queue.mjs`; it preserves the first track occurrence, validates the selected ID, inserts a standalone selection when needed and keeps that selection in a maximum 100-item window. Native Swift also deduplicates its queue before shuffle.
- Added `apps/ios/tests/queue.test.mjs` covering repeated IDs, standalone selection, malformed entries and long queues. Existing iOS simulator CI already runs `tests/*.test.mjs`.
- GitHub Actions and simulator results for this commit still need a confirmed green result. No production rollout is authorized.

## Network recovery: preserve listening position
- When native AVPlayer encounters a transient stream failure, the bounded retry now captures the prior audible timestamp before replacing its item, and seeks to a position one second earlier (when duration is known). This applies to music and podcasts rather than restarting from zero.
- Resume positions are finite, positive and clamped before the item end. Where duration/time is unavailable, the original safe start/resume behavior is preserved.
- Swift queue-policy assertions cover a normal timestamp, near-end playback, invalid/unknown durations, negative/nonfinite times and short tracks.
- Native device/simulator validation is still required to verify network transitions, seek completion and actual decoded playback; these code changes are not evidence of a passing simulator build.

## Consecutive network retry position preservation
- The native AVPlayer now carries a captured resume point across consecutive transient retry failures, including authorization attempts that fail before a replacement AVPlayerItem has a timestamp.
- A fresh track selection or explicit playback reset clears the retained point; terminal failure also clears it to avoid carrying a position into an unrelated track.
- The pure Swift retry-position policy validates fallback values and prefers newly measured playback when available. Regression assertions cover two failures, invalid fallback values, and progress beyond the previous resume point.
- Verification is pending macOS/iPhone simulator and live background playback tests. Existing Vercel previews had not yet completed at inspection time.

## Retry cancellation and late UI events
- A user pause during a pending native network retry cancels the retry timer as before, but explicit Play now retains the last recoverable position when restarting the same track. Changing tracks, resetting playback or terminal failure clears recovery state.
- The iOS JavaScript player ignores a late `failed` bridge event unless its track ID matches the active item. The pure predicate `apps/ios/www/player-events.mjs` and regression test `apps/ios/tests/player-events.test.mjs` cover stale, empty and malformed events.
- An isolated Node v22 test of the matching predicate passed 3 checks locally. The complete repository test suite, macOS simulator audio and physical iPhone cases remain unverified.

## Independent Swift recovery regression checks
- Fixed a second retry edge case: if a replacement AVPlayerItem briefly reports a timestamp near zero before failing, its small timestamp no longer overwrites the earlier valid resume position. The candidate is bounded against the known track duration.
- Added Swift tests for a 2-second failed attempt after a 41-second resume point, for new forward progress, and for fallback clamping.
- Added `.github/workflows/ios-swift-policy.yml` to compile/run the native Swift queue policy on Ubuntu and run pure Node.js queue/event tests without Xcode or Capacitor package installation. This complements, but does not replace, the macOS simulator workflow.
- Five standalone native Swift retry-policy checks passed locally with Swift 6.2.1 on Linux. Full GitHub CI and native simulator results remain unconfirmed.

- Follow-up guard: explicit Play after cancelling a pending retry now preserves the saved resume point across the fresh playback authorization request; selecting a different track still clears it.

## AVPlayer callback Swift compilation gate
- Fixed two native AVPlayer error callbacks that attempted optional chaining (`self?.recover` / `self?.fail`) after a successful `guard let self = self` binding. This is a Swift compile error, confirmed against Swift 6.2.1 locally in a minimal isolated reproduction.
- Added `apps/ios/tests/swift-source.test.mjs` to detect the regression in the failure-notification and KVO callbacks.
- The lightweight `.github/workflows/ios-swift-policy.yml` now runs the regression test and triggers when `OddioAudioPlugin.swift` changes; the full macOS simulator workflow also runs all `apps/ios/tests/*.test.mjs` tests.
- The Swift reproduction demonstrates the old code did not typecheck. Full iOS app compilation and simulator audio tests are pending a confirmed GitHub Actions result; do not claim App Store readiness or a successful native build from this source check.

## Simulator CI compiler diagnostics (December 1, 2026)
- The simulator CI now retains the complete `xcodebuild` output, preserves the compiler's exit code using `set -o pipefail`, uploads `Oddio-xcodebuild-diagnostics` even on failed builds, and prints recent Swift/Xcode errors for diagnosis.
- Six focused policy checks compiled and passed with Swift 6.2.1 on Linux using a local reconstruction of the checked-in pure Swift policy; this is **not** a verified full repository CI run or iOS simulator build.
- The available GitHub connector's workflow-run listing only includes PR-triggered runs, so an empty result must not be interpreted as an Actions failure or success for branch push builds.
- Neither Vercel status nor isolated Swift policy tests establish App Store readiness; a green `Oddio iOS simulator` run and its audio smoke logs are mandatory.

## Simulator CI reliability follow-up (December 1, 2026)

- Corrected the local AVPlayer E2E backend assertion for the second track: both HTTP 200 (full file) and HTTP 206 (byte range) are valid stream responses. The simulator still independently requires decoded playback and Play/Pause/Next/Previous verification.
- Reordered macOS simulator setup so demo MP3 fixture generation completes before starting the Next.js API. Root dependencies are now installed with `npm ci` rather than mutating the lockfile with `npm install`.
- Raised the macOS simulator job timeout to 35 minutes to accommodate cold SwiftPM/Xcode dependency resolution; GitHub Actions usage remains subject to repository plan and runner billing rules.
- Added a dependency-free `ci-contract.test.mjs` guard covering API response codes, decoded playback markers, fixture setup order, and deterministic web install. The lightweight Linux Swift policy workflow also executes it.
- These commits fix CI false-negative conditions; success still requires a confirmed green GitHub macOS job and its uploaded smoke artifacts. Push-triggered workflow results are not accessible through the currently available GitHub connector.

## Isolated macOS CI path fix
- Fixed an actual macOS simulator workflow blocker: `apps/ios/tests/ci-contract.test.mjs` reads the checked-out repository's `.github/workflows/ios-simulator.yml` and `apps/web/src/app/api/stream/[id]/route.ts`, so running it from a temp directory containing only `apps/ios` throws a missing-file error before Xcode starts.
- The simulator workflow now runs `node --test apps/ios/tests/ci-contract.test.mjs` **from the repository root** before creating the isolated native app, then runs the other `tests/*.test.mjs` in isolation while excluding the root-dependent contract file. Added a guard test enforcing that split.
- A direct source-to-workflow consistency check confirmed the root test precedes the isolated copy, the temp suite excludes it, and the second-track HTTP check accepts both 200 and 206.
- The GitHub connector cannot list push-triggered Actions runs in this integration, and the `workflow_dispatch` button cannot appear while these workflow files are absent from the repository's default branch. Branch push remains the intended safe trigger; neither a green macOS build nor a simulator playback pass has been independently observed.

## Active development branch: main (December 1, 2026)
- PR #49 merged `feature/ios-privacy` into `main` with a regular merge commit (`7865a37`) preserving both histories. As of this merge, `main` contains all commits from the previous iOS branch.
- Future Oddio web and iOS development is on `main`. All five iOS GitHub Actions workflows now listen to `main` pushes, and the native simulator's isolated demo audio QA runs on `main`.
- The PR merge and subsequent workflow commits can trigger connected Vercel deployments. Confirm production deployment outcome separately from GitHub workflow success.
- Account-deletion POST remains disabled pending full privacy verification; app signing, simulator E2E, and App Store release still require green verified builds.

## Confirmed GitHub Actions failures and fixes (December 1, 2026)
- Simulator run [#46675991257](https://github.com/nineappsonline-hash/Oddio/actions/runs/46675991257) did **not** reach checkout or Xcode: GitHub reported an internal runner-allocation error, `The job was not acquired by Runner of type hosted even after multiple attempts`, with macOS arm64 capacity constraints. The workflow now targets the supported `macos-15-intel` runner. This changes the CI host architecture only, not the iOS Simulator app destination.
- Main CI run [#46675991087](https://github.com/nineappsonline-hash/Oddio/actions/runs/46675991087) failed in `verify` with `TS2307` because `deletion-preflight.ts` imported an `.mts` policy without its explicit suffix. The import now includes `.mts` and the web TypeScript config enables `allowImportingTsExtensions` (with `noEmit: true`). This does **not** enable account deletion; the executor remains disabled.
- The same CI run's `database` job passed, while `browser` was cancelled after an optimized Next.js production build hung until its 15-minute job limit. Browser E2E now starts the demo Next.js development server instead of duplicating production compilation, and the separate `verify` job retains responsibility for production build verification.
- These are code/workflow **fixes**, not proof that the new runs passed. Confirm a completed macOS simulator job with native audio smoke evidence and a green `verify` job before claiming success.

## Parallel native policy and simulator build (December 1, 2026)
- Previous confirmed macOS run [#46679718585](https://github.com/nineappsonline-hash/Oddio/actions/runs/46679718585) reached the hosted Intel runner, passed all 19 JavaScript tests, but crashed in Swift queue-policy test line 134 before Xcode. The assertion used 59.5 instead of the expected 58.9-second rewind and has since been corrected.
- The `Oddio iOS simulator` workflow now runs its Swift queue and retry assertions as a separate `native-policy` job on Ubuntu, independently from the macOS `build` job. A policy regression fails the workflow as a whole but no longer prevents macOS Xcode diagnostics and simulator evidence.
- A repository contract test checks the independent jobs. Neither a completed Xcode build nor a simulator audio QA pass was observed from this tool session.
- The Vercel web deployment for `d363b23` reported `BUILD_EXCEEDED_MAXIMUM_TIME`; later Vercel commit statuses showed deployment blocked by account controls. These are web deployment issues and do not establish iOS build status.
