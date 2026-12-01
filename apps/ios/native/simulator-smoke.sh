#!/usr/bin/env bash
set -euo pipefail
app="$1"
out="$2"
mkdir -p "$out"
bundle=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")
# simctl and unified-log commands can block indefinitely on a cold macOS runner.
# Bound each call separately so an audio/API failure is distinguishable from boot issues.
bounded() {
  local seconds="$1"; shift
  echo "[SimQA] Running (timeout=${seconds}s): $*" >&2
  python3 - "$seconds" "$@" <<'PY'
import subprocess,sys,time
seconds=float(sys.argv[1])
command=sys.argv[2:]
started=time.monotonic()
try:
    result=subprocess.run(command,timeout=seconds)
except subprocess.TimeoutExpired:
    print(f"FAIL: command exceeded {seconds:g}s: {' '.join(command)}",flush=True)
    sys.exit(124)
print(f"[SimQA] command finished rc={result.returncode} elapsed={time.monotonic()-started:.1f}s: {' '.join(command[:4])}",flush=True)
sys.exit(result.returncode)
PY
}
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
  bounded 25 xcrun simctl spawn "$udid" log show --last 3m --style compact --predicate 'process == "App"' > "$out/app.log" 2>&1 || true
  bounded 20 xcrun simctl shutdown "$udid" || true
}
trap cleanup EXIT
bounded 40 xcrun simctl boot "$udid" || true
echo "Waiting for iPhone simulator boot (maximum 240 seconds)"
python3 - "$udid" <<'PY'
import subprocess,sys
try:
    subprocess.run(["xcrun","simctl","bootstatus",sys.argv[1],"-b"],check=True,timeout=240)
except subprocess.TimeoutExpired:
    print("FAIL: simulator boot exceeded 240 seconds; API connection was not tested",flush=True)
    sys.exit(124)
PY
# Cosmetic status-bar overrides can hang SimulatorService and block app installation.
# Skip them in CI; screenshots remain valid without a forced clock.
bounded 180 xcrun simctl install "$udid" "$app"
launch=$(bounded 150 xcrun simctl launch "$udid" "$bundle")
echo "$launch" | tee "$out/launch.txt"
pid=$(echo "$launch" | sed -nE 's/^.*: ([0-9]+)$/\1/p' | tail -n 1)
[[ "$pid" =~ ^[0-9]+$ ]]
sleep 12
kill -0 "$pid"
bounded 30 xcrun simctl io "$udid" screenshot "$out/home.png"
bounded 30 xcrun simctl openurl "$udid" 'oddio://open/en/artists/smoke-test-missing-artist'
sleep 5
kill -0 "$pid"
bounded 30 xcrun simctl io "$udid" screenshot "$out/deep-link.png"
echo "PASS: installed, launched, survived warm deep link" | tee "$out/result.txt"
if [[ "${ODDIO_SIMULATOR_LOCAL_API:-0}" == "1" ]]; then
  echo "Starting native-only AVPlayer playback QA (CI Info.plist opt-in)"
  # Native player starts when the plugin loads, independent of JS deep-link events.
  # API compilation and simulator decoding may each take several seconds on cold runners.
  # Poll the focused native log instead of assuming everything finishes in 12 seconds.
  success=0
  for attempt in $(seq 1 10); do
    sleep 5
    kill -0 "$pid"
    bounded 25 xcrun simctl spawn "$udid" log show --last 3m --style compact --predicate 'process == "App" AND eventMessage CONTAINS[c] "OddioSimQA"' > "$out/audio.log" 2>&1 || true
    if grep -q 'Previous verified' "$out/audio.log" && grep -q 'Resume verified' "$out/audio.log" && grep -q 'Pause verified' "$out/audio.log" && grep -q 'Next verified' "$out/audio.log"; then
      success=1
      break
    fi
  done
  bounded 30 xcrun simctl io "$udid" screenshot "$out/audio.png" || true
  echo '--- Native AVPlayer diagnostic events ---'
  grep 'OddioSimQA' "$out/audio.log" | tail -n 45 || true
  if [[ "$success" != 1 ]]; then
    echo 'FAIL: native audio playback/control sequence incomplete (play, pause, resume, next, previous)'
    exit 1
  fi
  echo 'PASS: native AVPlayer played audio and verified pause/resume/next/previous' | tee -a "$out/result.txt"
fi
