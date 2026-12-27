#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=${1:-iphoneos}
case "$sdk" in
  iphoneos) arch=arm64; target=arm64-apple-ios17.0; platform=iPhoneOS ;;
  iphonesimulator) arch=$(uname -m); target="$arch-apple-ios17.0-simulator"; platform=iPhoneSimulator ;;
  *) exit 2 ;;
esac
xcodebuild -version
sdkroot=$(xcrun --sdk "$sdk" --show-sdk-path)
root=$PWD
out="$root/bin/ios"
mkdir -p "$out"
dir=$(mktemp -d "$out/$sdk.XXXXXX")
app="$dir/Payload/Drift.app"
mkdir -p "$app"
archive=dependencies/ios/lame-RELEASE__3_100.tar.gz
echo "d390e1754c4e5e702f7ee5a77e849a3c963758cfe5dacc1c64350c68196a29dd  $archive" | shasum -a 256 -c -
tar xzf "$archive" -C "$dir"
lame="$dir/lame-RELEASE__3_100/lame"
cp -R ui "$app/ui"
cp Notices.txt LICENSE update-public.txt "$app/"
cp "$lame/COPYING" "$app/LAME-LICENSE.txt"
python3 ios/Bundle.py "$app" "$platform"
plutil -lint "$app/Info.plist"
(
 cd "$dir"
 xcrun --sdk "$sdk" clang -O2 -arch "$arch" -target "$target" -isysroot "$sdkroot" \
   -DHAVE_CONFIG_H -DNDEBUG -I"$root/ios" -I"$lame/include" -I"$lame/libmp3lame" \
   -c "$lame"/libmp3lame/*.c "$root/ios/MP3.c"
)
xcrun --sdk "$sdk" swiftc -swift-version 5 -parse-as-library -O -sdk "$sdkroot" -target "$target" \
  -import-objc-header ios/MP3.h ios/*.swift "$dir"/*.o -o "$app/Drift"
xcrun vtool -show-build "$app/Drift"
if [ "$sdk" = iphoneos ]; then
  # The arm64 linker can add an ad-hoc signature. A signing tool must sign the IPA for an actual device.
  if codesign -d "$app/Drift" 2>/dev/null; then codesign --remove-signature "$app/Drift"; fi
  if codesign -d "$app/Drift" 2>/dev/null; then exit 1; fi
  (cd "$dir" && zip -q -r Drift.ipa Payload)
  mv "$dir/Drift.ipa" "$out/Drift.ipa"
  (cd "$out"; unzip -tq Drift.ipa; shasum -a 256 Drift.ipa > Drift.ipa.sha256; git rev-parse HEAD > commit.txt)
else
  codesign --force --sign - "$app"
  echo "$app" > "$out/simulator.path"
fi
