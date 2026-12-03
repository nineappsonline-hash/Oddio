#!/usr/bin/env bash
# Build an ARM64 iPhone IPA for personal signing; no Apple credentials are used.
set -euo pipefail
if [[ "$(uname -s)" != Darwin ]] || ! command -v xcodebuild >/dev/null; then
  echo 'This build requires macOS with Xcode. Use the Oddio iPhone IPA workflow on GitHub.' >&2
  exit 1
fi
source_root=$(cd "$(dirname "$0")/../../.." && pwd)
output="${1:-$source_root/dist/ios}"
mkdir -p "$output"
output=$(cd "$output" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/oddio-device.XXXXXX")
trap 'rm -rf "$work"' EXIT
cp -R "$source_root/apps/ios/." "$work/"
rm -rf "$work/node_modules" "$work/ios"
cd "$work"
# Personal device packages always use the production HTTPS API.
unset ODDIO_STAGING_ORIGIN ODDIO_SIMULATOR_LOCAL_API ODDIO_SIMULATOR_AUDIO_QA
python3 -m venv "$work/python"
"$work/python/bin/pip" install --disable-pip-version-check Pillow==11.3.0
npm ci --no-audit --no-fund
npm run build
npx cap add ios --packagemanager SPM
npx cap sync ios
"$work/python/bin/python" native/branding.py "$source_root/apps/web/public"
npx cap sync ios
python3 native/configure.py
python3 native/privacy_manifest.py
set -o pipefail
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' \
  -derivedDataPath "$work/DerivedData" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO \
  CURRENT_PROJECT_VERSION="${ODDIO_BUILD_NUMBER:-1}" build 2>&1 | tee "$output/xcodebuild-device.log"
app="$work/DerivedData/Build/Products/Release-iphoneos/App.app"
python3 native/verify-device.py "$app"
mkdir -p "$work/package/Payload"
ditto "$app" "$work/package/Payload/Oddio.app"
cd "$work/package"
ditto -c -k --keepParent Payload "$output/Oddio-unsigned.ipa"
cd "$output"
shasum -a 256 Oddio-unsigned.ipa > Oddio-unsigned.ipa.sha256
echo "Built: $output/Oddio-unsigned.ipa (requires personal signing before installation)"
