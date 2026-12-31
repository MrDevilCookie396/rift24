#!/usr/bin/env bash
# Runs on the CI emulator: installs the debug APK, starts the card image self test and waits for its result in logcat.
set -uo pipefail
APK=app/build/outputs/apk/debug/app-debug.apk
PKG=app.riftboundarena.fan
LOG=e2e-logcat.txt

adb install -r "$APK" || exit 1
adb logcat -c
adb shell am start -W -n "$PKG/.MainActivity" --es selftest cardimg || exit 1

for _ in $(seq 1 60); do
  sleep 4
  adb logcat -d > "$LOG"
  grep -q "RB-SELFTEST RESULT:" "$LOG" && break
done

adb exec-out screencap -p > e2e-screen.png || true
echo "----- app log -----"
grep -E "RiftboundArena|RB-SELFTEST|AndroidRuntime" "$LOG" | cut -c1-400 | tail -n 80
if grep -q "RB-SELFTEST RESULT:PASS" "$LOG"; then
  echo "Card image self test: PASS"
  exit 0
fi
echo "::error::Card image self test did not report PASS (see the app log above)"
exit 1
