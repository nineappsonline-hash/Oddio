# Oddio Flutter player

This app shares the Oddio catalog at https://oddio.online using `/api/search` (including cursor pagination), and `/api/tracks/:id/playback`. Streams are authorized when an audio source is prepared. No database credentials are shipped.

Run Flutter commands from `apps/flutter`. Install Flutter and Rust, then run `flutter pub get`, `flutter gen-l10n`, `dart format .`, and `flutter analyze --no-pub`. Native core changes require regenerating its platform library using the existing tool/rust build tooling before device playback. See [verification results](VERIFICATION.md).

The Home tab opens the Oddio catalog with search and pull to refresh. Local library and other existing player tabs remain available. Oddio tracks use stable `oddio:` identities. Private account playlists and favorites are not synchronized by this integration.

The player derives from Wispie; upstream GPL-3.0 license and attribution remain in LICENSE and README.md.
