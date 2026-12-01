# Oddio iPhone / Android — Native app foundation

This is a separate **React Native + Expo** app (not a PWA or an embedded website). The first screen uses the brand's matte black and dark petrol palette.

## Run

From the repo root: `npm install`, then `npm run start --workspace @oddio/mobile`. For an iPhone, use Expo Go if compatible with your installed SDK, or a development build. Running the iOS simulator locally requires macOS/Xcode; cloud iOS builds may require Apple developer credentials/paid services.

## Current scope

- Native Home, Search and Library tab navigation with dark styling.
- Links to the existing live website for browsing while native APIs are being integrated.
- Search and Library are **UI-only**, not linked to production. Audio playback, auth, track catalogs, artwork, artist studio and notifications are **not implemented** in this foundation.
- No demo data is presented as real production content.

## Next implementation steps

1. Provide authenticated, mobile-safe catalog and signed playback API contracts on the web backend.
2. Native login with Supabase via secure session storage, proper auth callbacks.
3. Native player using `expo-audio` and signed streaming endpoints, including background playback and remote controls.
4. Native search, saved library, playlist management, podcasts and RTL Arabic localization.
5. Physical iPhone acceptance test and App Store compliance review.

Keep service-role keys and R2 secrets server-side; never bundle these in the app. Do not submit the app to Apple as a website-only shell.
