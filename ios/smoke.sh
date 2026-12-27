#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
id=studio.drift.remix.ios
out=$PWD/bin/ios
app=$(cat "$out/simulator.path")
# Choose a fresh iPhone on the ephemeral runner. Never erase a developer device.
read -r type runtime < <(xcrun simctl list -j devices available | python3 -c '
import json, sys
devices=json.load(sys.stdin)["devices"]
for key in sorted(devices,reverse=True):
    if ".iOS-" not in key: continue
    for d in devices[key]:
        if d["name"].startswith("iPhone") and d["isAvailable"]:
            print(d["deviceTypeIdentifier"],key)
            sys.exit(0)
sys.exit("An iOS Simulator runtime is required")')
device=$(xcrun simctl create "Drift QA" "$type" "$runtime")
trap 'xcrun simctl shutdown "$device" >/dev/null 2>&1 || true; xcrun simctl delete "$device"' EXIT
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" "$id" --drift-test
data=$(xcrun simctl get_app_container "$device" "$id" data)
for n in {1..120}; do
  if [ -s "$data/Documents/smoke.txt" ]; then
    cat "$data/Documents/smoke.txt"
    grep -q '^PASS' "$data/Documents/smoke.txt" || exit 1
    xcrun simctl io "$device" screenshot "$out/studio.png"
    exit 0
  fi
  sleep 1
done
echo "Drift did not finish the simulator check"
test ! -f "$data/Documents/step.txt" || cat "$data/Documents/step.txt"
exit 1
