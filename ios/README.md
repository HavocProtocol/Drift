# Drift for iPhone

This is the native Swift host for the existing web studio. The minimum deployment target is iOS 17. Windows, Android and iPhone share the UI, audio processing, presets, motion, beat analysis, artwork and branding. The iPhone host uses UIKit, WKWebView, AVFoundation, MediaPlayer, Network, Security, SafariServices, CryptoKit and LAME. The deployment target is an iPhone in portrait orientation.

Drift 2.3.0 shares the waveform editor, ten-band EQ, 28 presets, JSON preset import and export, and muted MP4 backgrounds. The Files picker saves batches as separate numbered files. The video writer accepts both landscape and portrait at 720p through 2160p, subject to device limits. Test large exports on hardware before relying on them.

## Build from any computer

Open [Drift iOS in GitHub Actions](https://github.com/HavocProtocol/Drift/actions/workflows/ios.yml) and choose **Run workflow** on main. Changes to the app or workflow on main also start a build. The workflow uses a [standard Apple Silicon runner](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) on a public repository, read-only source permissions and no Apple credentials. If a run expires waiting for capacity, clear **Apple Silicon** when starting a manual run to use Intel. Both runner types build the same ARM64 device target and use their native architecture for the simulator. Private copies skip the job to avoid consuming private macOS runner minutes.

Download **Drift-iOS** for the unsigned device IPA, a checksum and the commit ID. **Drift-Simulator** holds the test screenshot separately when available. Screenshot upload is optional. The simulator tests must pass. An IPA is saved after compilation even if the simulator fails. Only successful runs qualify for releases. Artifacts expire after three days. For a durable download, use the IPA attached to a release that includes iOS. Maintainers on Windows can run `.\tools\add-ios-release.ps1` with GitHub CLI to fetch or request the exact pushed revision. The release preparation script invokes this step for every release.

An IPA is a package. To run this one on a physical phone, you must sign it for that device through a compatible installation method. Do not send Apple credentials to Drift, to a workflow, or to another person. Keep the same identity and app identifier across upgrades. This build is not an App Store or TestFlight upload.

## Local build on macOS

Check out the repository and select a full Xcode installation with an iOS Simulator runtime. From the project root, run the following commands.

```sh
bash ios/build.sh iphoneos
bash ios/build.sh iphonesimulator
bash ios/smoke.sh
```

The build reads AndroidManifest.xml for version and build numbers. It renders the existing four strokes from the Android vector into icon sizes, checks the vendored LAME SHA-256, compiles the encoder sources for the selected SDK and compiles the Swift host with the Xcode toolchain. Device output goes to `bin/ios/Drift.ipa`. The simulator script uses a dedicated temporary iPhone. The simulator-only test imports the 48 kHz bundled demo through AVFoundation, applies cuts, fades, EQ, warmth, low-pass, speed and pitch, and validates short WAV, MP3, FLAC and 720p MP4 exports. It also saves and verifies a mix in a temporary Library. No personal library, account or network service is needed.

For bridge tests use `node tools/check-ui.cjs --ios` from the project root after installing the locked packages in tools/. Add `--webkit` only with a Playwright WebKit build that includes Web Audio. The Windows WebKit port tested here lacks AudioContext.

## Native behavior

- The local web server binds only to the loopback interface. A random path limits access to bundled assets and explicitly selected media. Navigation and native messages are restricted to the main studio document. Settings survive port changes through app-private preferences.
- Opening a track asks for access through Files. Reopen uses a security-scoped bookmark. Turn off **Reopen last track** to forget it. Imports are limited to ten minutes and formats readable by AVFoundation. The system may require downloading iCloud files first.
- WAV, FLAC and AAC encoding use Apple audio APIs. MP3 uses LAME at 320 kbps. The studio renders the same 30 fps scenes as the other hosts. The native encoder receives individual JPEG frames and writes H.264 with AAC. Keep Drift in the foreground during export.
- Discord uses the same public ID, PKCE, state validation and loopback callback. Browser approval takes place in a Safari sheet. In connected builds, signing in registers the verified Discord identity with Drift Home in the background. Signing in after accepting the terms automatically copies existing and new library mixes. Sessions persist in Keychain. The in-app camera reads pairing codes locally. Local Wi-Fi sync uses the existing Windows protocol and a certificate fingerprint from the pairing code. The paired credential stays in the device Keychain.
- Before broad distribution test real device signing, audio interruptions and background playback, iCloud access and reopening, camera and manual pairing, Discord authorization, authenticated two-way transfers, long exports and in-place upgrades. Simulator coverage does not establish those results.
