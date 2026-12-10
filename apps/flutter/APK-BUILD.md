# Android APK

From `apps/flutter`, install Flutter 3.50.2, Android SDK 36, NDK 28.2.13676358, JDK 21, and Rust with the `aarch64-linux-android` target. Then run:

```sh
flutter pub get
WISPIE_ABI_FILTER=arm64-v8a flutter build apk --release --target-platform android-arm64
```

Run `flutter pub get`, not only `dart pub get`, to generate native plugin registration. The APK is produced at `build/app/outputs/flutter-apk/app-release.apk`.

Without `android/key.properties`, the existing build configuration uses the local Android testing certificate. Set up your own release signing configuration for distribution.

Build compatibility fixes: SDK 36 with permission_handler 11.4; AGP 9.1.1 and Kotlin 2.4.10; removal of the retired Arthenica repository; and a vendored embedded-browser Android plugin using the optimizing ProGuard default.

Verified APK: 29,341,376 bytes; SHA-256 `b0649c89fa1504e2bc9c17ba06bc69e8b731779624c77791c56e0f08006a1fab`. Signature, archive, package identity, and required native libraries passed verification. No Android device was connected for runtime testing.
