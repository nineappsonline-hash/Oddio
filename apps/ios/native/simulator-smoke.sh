#!/usr/bin/env bash
set -euo pipefail
app="$1"
out="$2"
mkdir -p "$out"
bundle=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")
xcrun simctl list devices available -j > "$out/devices.json"
udid=$(python3 - "$out/devices.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))["devices"]
for runtime in sorted(d,reverse=True):
    if "iOS-" not in runtime: continue
    for device in d[runtime]:
        if device.get("isAvailable") and device["name"].startswith("iPhone"):
            print(device["udid"]); sys.exit(0)
raise SystemExit("No available iPhone simulator")
PY
)
echo "Selected simulator: $udid, app: $bundle"
cleanup() {
  xcrun simctl spawn "$udid" log show --last 3m --style compact --predicate 'process == "App"' > "$out/app.log" 2>&1 || true
  xcrun simctl shutdown "$udid" || true
}
trap cleanup EXIT
xcrun simctl boot "$udid" || true
echo "Waiting for iPhone simulator boot (maximum 240 seconds)"
python3 - "$udid" <<'PY'
import subprocess,sys
try:
    subprocess.run(["xcrun","simctl","bootstatus",sys.argv[1],"-b"],check=True,timeout=240)
except subprocess.TimeoutExpired:
    print("FAIL: simulator boot exceeded 240 seconds; API connection was not tested",flush=True)
    sys.exit(124)
PY
xcrun simctl status_bar "$udid" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 --batteryState discharging --batteryLevel 100 || true
xcrun simctl install "$udid" "$app"
launch=$(xcrun simctl launch "$udid" "$bundle")
echo "$launch" | tee "$out/launch.txt"
pid=$(echo "$launch" | awk -F ': ' 'END {print $NF}')
[[ "$pid" =~ ^[0-9]+$ ]]
sleep 12
kill -0 "$pid"
xcrun simctl io "$udid" screenshot "$out/home.png"
xcrun simctl openurl "$udid" 'oddio://open/en/artists/smoke-test-missing-artist'
sleep 5
kill -0 "$pid"
xcrun simctl io "$udid" screenshot "$out/deep-link.png"
echo "PASS: installed, launched, survived warm deep link" | tee "$out/result.txt"
if [[ "${ODDIO_SIMULATOR_LOCAL_API:-0}" == "1" ]]; then
  echo "Starting local AVPlayer playback via simulator-only QA URL"
  xcrun simctl openurl "$udid" 'oddio://qa/audio'
  sleep 12
  kill -0 "$pid"
  xcrun simctl io "$udid" screenshot "$out/audio.png"
  xcrun simctl spawn "$udid" log show --last 3m --style compact --predicate 'process == "App"' > "$out/audio.log" 2>&1
  if ! grep -q '\[OddioSimQA\] AVPlayer advanced past 2 seconds' "$out/audio.log"; then
    echo 'FAIL: AVPlayer never confirmed decoded audio progressed past 2 seconds'
    tail -n 60 "$out/audio.log" || true
    exit 1
  fi
  echo 'PASS: native AVPlayer actually decoded and advanced demo audio' | tee -a "$out/result.txt"
fi
