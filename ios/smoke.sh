#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
id=studio.drift.remix.ios
out=$PWD/bin/ios
app=$(cat "$out/simulator.path")
# Choose a runtime supported by the active Xcode instead of a newer, incompatible SDK.
mode=${1:-all}
if [ "$mode" != test ]; then
sdk=$(xcrun --sdk iphonesimulator --show-sdk-version)
read -r type runtime < <(xcrun simctl list -j devices available | python3 -c '
import json, sys
devices=json.load(sys.stdin)["devices"]
sdk=tuple(map(int,sys.argv[1].split(".")))
for key in sorted(devices, reverse=True):
    if ".iOS-" not in key or tuple(map(int,key.split(".iOS-")[-1].split("-"))) > sdk:
        continue
    phones=[d for d in devices[key] if d["name"].startswith("iPhone") and d["isAvailable"]]
    if phones:
        phone=min(phones,key=lambda d: ("Pro" in d["name"] or "Max" in d["name"], "SE" in d["name"]))
        print(phone["deviceTypeIdentifier"],key)
        sys.exit(0)
sys.exit("An iOS Simulator runtime is required")' "$sdk")
echo "Testing $type with $runtime on the $sdk SDK"
device=$(xcrun simctl create "Drift QA" "$type" "$runtime")
echo "$device" > "$out/simulator.id"
xcrun simctl boot "$device"
if [ "$mode" = boot ]; then exit 0; fi
else
device=$(cat "$out/simulator.id")
fi
# GitHub disposes of the whole VM. On a developer Mac, remove only our new simulator.
if [ "${GITHUB_ACTIONS:-}" != true ] && [ "$mode" = all ]; then
  trap 'xcrun simctl shutdown "$device" >/dev/null 2>&1 || true; xcrun simctl delete "$device"' EXIT
fi
echo "Waiting for SpringBoard"
xcrun simctl bootstatus "$device"
echo "Installing the simulator build"
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" "$id" --drift-test
data=$(xcrun simctl get_app_container "$device" "$id" data)
for n in {1..210}; do
  if [ -s "$data/Documents/smoke.txt" ]; then
    if [ -s "$data/Documents/frames.txt" ]; then cat "$data/Documents/frames.txt"; fi
    cat "$data/Documents/smoke.txt"
    xcrun simctl io "$device" screenshot "$out/studio.png"
    grep -q '^PASS' "$data/Documents/smoke.txt" || exit 1
    exit 0
  fi
  if [ $((n % 10)) -eq 0 ] && [ -s "$data/Documents/step.txt" ]; then cat "$data/Documents/step.txt"; fi
  sleep 1
done
echo "Drift did not finish the simulator check"
test ! -f "$data/Documents/step.txt" || cat "$data/Documents/step.txt"
xcrun simctl io "$device" screenshot "$out/studio.png"
exit 1
