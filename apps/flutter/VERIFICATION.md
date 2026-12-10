# Oddio integration verification

Verified on 2026-12-10.

- Native core: `cargo check --locked -p wispie_core` passed.
- Native core: `cargo clippy --locked -p wispie_core -- -D warnings` passed.
- Native debug library built for temporary FFI probes; no Flutter app build was run.
- Localization generation completed; untranslated locale keys fall back to English.
- Dart formatting checked across the imported source.
- Temporary native/API probes: all 11 passed. Catalog count: 50. Authorized stream status: 206; bytes received: 1024.
- Probe cases: deduplication and pagination cursor; duration and stable identity; persisted source inference; legacy YouTube identity; malformed envelope rejection; API error rejection; empty catalog; live catalog; live search; playback authorization; audio byte retrieval.

The installed Flutter prerelease SDK reports deprecation notices for existing `package:flutter/material.dart` imports. Analyze with `flutter analyze --no-pub --no-fatal-infos` to distinguish these informational notices from errors and warnings. The recommended replacement package is not included in this SDK checkout, so imports remain compatible with the existing app.

Device UI, background playback, and platform packages were not built or launched. Private Oddio account data is not synchronized; this integration shares the public production catalog and authorized song streams.
