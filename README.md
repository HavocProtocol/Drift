# Drift

Drift is a remix studio for Windows, Android and iPhone. Start with the included track, **Midnight Drive**, or open a song of your own.

Visit the [Drift website](https://drift-home.taild3d561.ts.net/) for the interactive demo, scenes and downloads. The [latest stable release](https://github.com/HavocProtocol/Drift/releases/latest) is 2.4.0.

## 2.5.0 development preview

The following changes are in development. All editing and export tools remain free.

- **Settings → Performance** adjusts preview quality and battery use. Automatic mode uses a device memory estimate. Low memory reduces preview work and limits advance loading. Start with 720p on a 4 GB laptop. Windows and Android can prefer a hardware video encoder when supported.
- **Edit audio → Multitrack & automation** combines up to four source files and 32 clips. Drag, split, duplicate, trim, crossfade, set markers and snap to beats. Mute or solo clips, match approximate levels and check peaks with Preview mix. Volume, pan, tape speed and reverb can change from start to end. Tape speed also changes pitch. Other effects include EQ, 8D rotation, tremolo, vibrato, phaser, flanger, vinyl flutter, tape saturation, bitcrusher and telephone. Apply the mix to use it in the studio. In low memory mode, the arrangement including effect tails can last five minutes, with eight minutes of source audio in total.
- **Visuals → Video creator** previews landscape, portrait and square layouts. Drag text or artwork, set ending positions and sizes, add a record or cassette, load a font, cycle through scenes or pick an extra visualizer. Import LRC or SRT files or add lines at the playhead. Karaoke sweeps across each timed line. Save a thumbnail or choose the matching frame size in Export.
- **Export** adds clip ranges, size estimates and selectable bitrates. Video supports 24, 30 and 60 fps. AAC audio uses an M4A container. Windows also offers WebM with VP9 and Opus. Pause and resume work between render steps, before final encoding. Device support and available storage affect the largest usable frame size.

With playback restoration enabled, Drift rebuilds the last applied mix from the original queue when it reopens. Keep the same files available. Unapplied layer edits, the current video design and up to ten export settings stay on this device. Reopen Multitrack to review the draft. Reopen custom images and fonts after restarting. The design applies across tracks until you clear it. Queued jobs use the current mix and ask for a destination when opened. Interrupted exports restart from the beginning. Save a rendered mix to share the result through your library.

In Video creator, **Album art** appears when a supported track has an embedded cover. **Word glow** divides each subtitle interval evenly between words. Use **Line sweep** for continuous highlighting.

## 2.4.0 features

- **Queue → Playback settings** offers repeat, shuffle, gapless transitions, crossfade, a sleep timer and an A–B loop. Drag rows or use the arrow controls. Recent selections and playback state resume paused. Up to 50 file references are kept on the device. Disable the reopen setting to forget them. A provider can deny persistent access or move files. The first 1.5 MiB of supported files can supply ID3v2.3/2.4 title, artist, album and JPEG or PNG artwork. Long tracks on low-memory devices can use ordinary transitions.
- **Edit audio** offers waveform zoom, scrolling, beat markers, tempo estimation, snapping, selection preview, trim and cut history, edge-silence removal, peak normalization and reverse. Preview plays the selected source interval. Apply edits to hear the processed result. Equalizer adds compression, peak limiting, distortion and chorus. Open a saved project to save the current state as another version. The original media remains local.
- **Visuals → Design your visual** adjusts colors, image filters, response to beats, particles, spectrum layout, dancer, caption and title or artist overlays. Choose the owl or the original headphone cat. Save looks locally or share a JSON preset. Custom media is excluded. Select MP4 to choose a landscape, short-form portrait, square or custom even-sized frame. Hardware support, RAM and available storage vary. Start at 720p on a 4 GB laptop.
- **Account → Drift+** shows verified membership and accepts one-time codes from a compatible server. Drift+ currently provides an optional account badge. There are no payments or restricted editing tools. Read [Premium Management](server/PREMIUM.md) for setup, migration, safety and validation. An older server can still sync compatible projects. Drafts with newer settings stay local until the server is upgraded.

Drift's own application and server code is licensed under the [GNU General Public License, version 3](LICENSE) (GPL-3.0-only). Third-party components retain their respective licenses. See [third-party sources and notices](THIRD_PARTY.md) and [artwork credits](Artwork.txt). The software license does not grant trademark rights.

## Install

**[Windows EXE](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.exe)** · **[Android APK](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.apk)** · **[iPhone IPA (unsigned)](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.ipa)** · [Release notes and checksums](https://github.com/HavocProtocol/Drift/releases/latest)

![Drift studio](previews/Drift-2-Studio.png)

### iPhone preview

Starting with version 2.1.1, [GitHub Releases](https://github.com/HavocProtocol/Drift/releases) includes an ARM64 **unsigned** `Drift.ipa` for iOS 17 and newer. Development builds are available as the **Drift-iOS** artifact from a successful [iOS workflow](https://github.com/HavocProtocol/Drift/actions/workflows/ios.yml) run.

Use an iOS signing and installation tool with your own Apple account. The IPA cannot be installed directly from a browser. Keep the same signing identity and bundle identifier for upgrades and keep your existing installation in place. Drift can open the matching GitHub release in Safari when a newer IPA is available. No Apple login or signing material belongs in the repository.

Open tracks and custom images from Files. Audio import uses the codecs available to AVFoundation. Exporting a guest mix opens the Files destination chooser once encoding finishes. While playing, use Control Center or the Lock Screen for transport. The first time you pair with a Windows PC, allow local network access. Camera access is needed only for QR capture. Entering the pairing details manually also works. See the [iOS build guide](ios/README.md).

### Updates

Starting with 2.1.0, Drift checks GitHub Releases in the background when it opens. This sends a standard HTTPS request to GitHub without your music, account details or a GitHub token. Choose **Later** to keep working, or use **Settings → Check for updates**. Offline startup stays quiet. Save any work before installing.

- Windows downloads the full replacement in the folder containing Drift.exe, checks it, keeps the previous file with a `.previous` suffix and restarts. Use a folder you can write to.
- Android downloads the full APK into app-private storage, checks its version and signing identity, then asks the system installer to update Drift. Android may ask you to allow installs from Drift. You can turn this off again after updating.
- Earlier versions require a one-time manual install. The separately signed Android QA app is a different package with independent data. Keep it installed if you need its library.

Both clients authenticate a small signed release record using the public key bundled into the application. They check the SHA-256 digest and size of the download before installing. The update signature is separate from Windows Authenticode. See [Releasing Drift](RELEASING.md).

### System requirements

**Windows** — Run the latest **Drift.exe** from the current build. This unsigned x64 app needs .NET Framework 4.8 and the Microsoft Edge WebView2 Runtime. It contains its own FFmpeg encoder. On first import or export it unpacks about 106 MiB into `%LOCALAPPDATA%\Drift\encoders` and checks the executable before use. The cache is shared between builds with the same encoder. No FFmpeg installation or PATH change is needed. The preserved original `releases/Drift-2-Windows.exe` predates this change.

**Android** — Copy **Drift.apk** to a 64-bit Android phone and open it to install. Android may ask whether your file manager can install this app. The APK is signed for direct installation. It supports arm64-v8a and x86_64, requires Android 9 or later with an up-to-date Android System WebView, and includes its media encoder.

## What’s new in Drift 2.3.0

**All editing and export tools are free**, including guest file export. Drift 2.3.0 adds waveform editing, a ten-band EQ, shareable presets, MP4 backgrounds, portrait and 4K output, and batch export. On an updated Drift Home server, Account → Membership & codes can show a Drift+ profile badge. There is no payment, subscription renewal or feature restriction.

## Create your first mix

1. Press **Play**, then try **Presets**. Tap a row to listen, filter by mood, search the 28 presets, or mark favorites with a heart. **My presets** lists your saved effects. Use **Share current** to save a JSON file with effects only. Use **Import file** to preview its name and apply it. Save separately to keep it.
2. In **Studio**, adjust speed, pitch, reverb, echo, bass, treble and stereo width. Double-click a slider to reset it. **Edit audio** opens the waveform. Drag or enter source seconds to keep a range, remove up to 16 sections, and set fades on the result. **Restore original audio** undoes the audio edits. The Equalizer tab adds ten bands, Warmth and Low-pass. **Save preset** remembers effects. **Save** keeps a rendered song or video.
3. Select **Visuals** to choose a scene or load a JPG, PNG, WebP, GIF or a compatible H.264 MP4. Video backgrounds loop silently and follow the output timeline. The background light, camera motion and scene details follow the audio. In **Settings**, toggle the beat effects, particles, spectrum and dancing headphone cat independently. Reduce motion simplifies the live preview and skips the opening sequence. The startup sound has its own switch.
4. **Export** works for guests and signed-in users. Choose MP3 at 320 kbps, WAV, FLAC, or MP4 at 720p, 1080p, 1440p or 2160p (4K). MP4 supports 16:9 and 9:16 with H.264, 30 frames per second and stereo AAC. It uses the processed audio to drive the animated scene, dancing cat and spectrum according to your selections. The interface is excluded. Reduce motion affects the preview only.
5. **Save** requires sign-in. It renders an MP3 or MP4 into **Library**. Tap a saved item to play it or use the download button for a copy. The library stores finished media. Keep original tracks and presets if you want to remix them later.
6. Open two or more of your tracks. In **Track queue** or **Export**, choose **Batch export**. Pick 2–50 tracks and a format. Drift processes them sequentially using the same effects and visual. Only the current track uses its cuts, trim and fades. You get one ZIP on Windows or Android and individual files in the iOS Files picker. Batch exports stay on your device.

On a phone, the folder opens a track, the disk saves to Library and the arrow exports to a file.

Drift renders your edited selection, or the full track by default. Playback volume and mute only affect monitoring. Echo and reverb add three seconds for decay. Keep tracks under 20 minutes on Windows and 10 minutes on Android. Longer or high-resolution mixes use substantial RAM and temporary disk space. Keep the app in the foreground while rendering. Start with 720p on phones or computers with 4 GB RAM. Higher resolutions depend on available memory, storage and the encoder. Before syncing projects with advanced effects or cuts, upgrade Drift Home and your other apps. If the server is still on 2.2.0, the new app holds these settings on your device until it detects an upgraded server. Older clients may lose them when replacing a project.

## Android controls

Play a track and swipe down to open Android’s media controls. Tap the player to return to Drift. The system decides how many buttons to show. When a track is paused for two minutes, Drift releases the media session. The app also stops the session when you remove its task from Recents.

**Settings → Reopen last track** is on by default. Android remembers read access to the most recently opened source track when its file provider supports it. The track reopens paused at the beginning. Turn the setting off to forget the selection. If the file moves or the provider revokes access, select it again with **Open track**.

To sign in, approve Discord in your browser and tap **Return to Drift**. You can also switch back through Recent apps. If you stop partway, use **Cancel sign-in** in Drift before trying again.

## Desktop controls

- Select the **mini player** icon just left of the account icon for a floating, always-on-top player. Drag its background to move it. Use the top-right expand button to return to Studio.
- Enable **Settings → Minimize to system tray**, then minimize Drift. Find the Drift icon in the Windows notification area or its overflow menu. Double-click to restore or right-click for playback, mini player and quit. Closing the app exits it.
- **Space** plays or pauses. **B** compares the original. **F** toggles focus. **L** loops. **M** mutes. **Q** opens the queue. The arrow keys skip ten seconds. **Ctrl+O** opens a track and **Ctrl+E** exports.

## Accounts and two-way sync

Library editing and account tools require Drift 2.2.0 or later and an upgraded Drift Home. Use matching 2.4 clients and server to sync the new project effects and visual settings.

1. Open **Account** or **Library**. Read the **Terms of Service**, check the agreement and choose **Continue with Discord**. Approve the request and return to Drift. Use the same account on each device. Email sign-in remains unavailable. Remixing and exporting files as a guest stays local.
2. In connected builds, signing in automatically copies existing and new library mixes to Drift Home. Keep Drift open for transfers. **Save to library** queues the finished MP3 or MP4 immediately. The Library shows the current transfer state. Once uploaded, open Drift on another device to receive it. An open Library checks again every 12 seconds. Returning to the foreground or reconnecting also triggers a check.
3. Copies never replace conflicting files. New account presets, editable projects, profile details and library collections sync. Existing local presets, original tracks, custom artwork and the queue stay local. Sign in again if Discord access expires and cannot be renewed.
4. Drift Home receives the Discord access token over HTTPS for identity verification. The operator can see account details, connection dates, storage use and uploaded media. Read **Settings → Terms of Service** for details. Signing out clears the remembered sign-in and keeps local library files.

### Library tools

- Use **Edit** to rename a saved mix, choose a folder, add comma-separated playlists, or delete the synced mix. Deletion requires a connection and confirmation. Matching copies on other 2.2 installations disappear at their next sync. Old apps can retain copies. Deleting files outside Drift can cause them to download again.
- Search titles, formats, folders and playlists. Sort by date, title, duration or size. Open a track, then choose **Library → Save project**. Find it under **Projects**. Projects store settings and the source filename. Reopen the original file on another device or apply the settings to a different track. Select custom artwork again when needed.
- Edits queue locally during outages. Resolve conflicting edits from **Account**. The Library shows progress for the current file. Windows can sync while minimized or in the tray. Android and iOS can schedule library transfers subject to OS, network and battery limits. Open the app for immediate sync.
- Use **Account → Profile & devices** for your display name, bio, recent devices and permanent account deletion. This deletes live server data and blocks automatic re-registration. Keep separate copies of your work. See the [operator guide](server/README.md) for retention and recovery.

### Optional direct pairing

- On a trusted private network, choose **Account → Pair a phone → Show pairing QR** on Windows. Keep both apps open. Windows listens on the displayed private IPv4 address on TCP port 43829. Keep this port private.
- On Android or iPhone, open **Account → Pair with Windows → Scan pairing QR**. Allow camera access and center your own PC code. Drift decodes it locally and connects automatically. You can also enter the address and one-time code. The devices must use the same account.
- Previously paired phones check for changes while open. After a PC restart, enable the listener again. **Stop pairing** revokes the stored PC pairing. **Forget this PC** removes the link on the phone. Direct pairing is independent of account storage and works without a configured Home service.

### Configure Discord

**For the Drift maintainer only.** Drift is already registered for both platforms. Keep this exact URL under **OAuth2 → Redirects** in the [Discord Developer Portal](https://discord.com/developers/applications). The callback runs locally on the device running Drift.

`http://127.0.0.1:43827/callback`

The numeric **Application ID** from **General Information** is stored as text in the `content` attribute of the `discord-application-id` meta tag in `ui/index.html`. If the registration changes, update that value and rebuild both platforms. Both embed this file and ignore older per-device IDs. An empty or malformed ID disables Discord sign-in. Keep all secrets out of the project. The preserved releases still use the previous setup screen.

Keep Drift open until the browser says to return. A redirect mismatch usually means the scheme, host, port, path or trailing slash is different. A listener error may mean another login is using TCP port 43827.

Drift uses the [Discord OAuth2 authorization code flow with S256 PKCE](https://docs.discord.com/developers/topics/oauth2#pkce) and the identify scope. No bot, client secret, hosting, or token entry is needed. Discord permits this initial code exchange for public and confidential clients. The native clients store the session under Windows DPAPI, Android Keystore encryption or iOS Keychain protection. For renewal without an embedded secret, enable **Public Client** in the Discord application’s OAuth2 settings. See [Discord’s refresh-token instructions](https://docs.discord.com/developers/topics/oauth2#refresh-token-exchange-example). Drift requests renewal from Discord when necessary. Refresh credentials stay on the device.

## Optional Drift Home server

Open [the phone setup guide](server/Phone-Setup.html) or [the server instructions](server/README.md). The public release has a pilot endpoint configured. Direct local library sync stays available. For your own deployment, configure your HTTPS origin before building.

## Website

The standalone site in `web/` uses Node.js and serves only the listed public assets. In PowerShell 7 with FFmpeg available, run `$site = .\tools\package-site.ps1` and then `node tools/check-site.cjs $site` with the optional browser test dependencies installed. Deploy the resulting `$site.zip` separately from Drift Home. Use `node server.mjs` in the expanded directory with the host's assigned `PORT`. Discord joining is disabled until a server invite is available.

## Storage and builds

Windows stores extracted files, settings and account libraries under `%LOCALAPPDATA%\Drift`. Android uses private app storage. Passwords are checked with salted PBKDF2-SHA256 verifiers. App sign-in controls access through the interface. Media files are not separately encrypted at rest. Protect access to the Windows user account and phone.

For developers, extract the source ZIP and run the following in PowerShell 7 on Windows.

- `.\build.ps1` builds `bin\Drift.exe` with the .NET Framework x64 compiler and bundled WebView2 SDK libraries.
- `.\build.ps1 -Preview` builds `bin\Drift-Preview.exe` with an isolated Windows profile and updates disabled. `.\tools\test-android.ps1` builds Drift Preview in the separate Android QA package. Stay signed out to try local editing with the demo. Signing in to either preview connects to the live service.
- `node tools/check-ui.cjs --25` tests the mixer, video creator, local queue and render controls in a temporary browser profile. `.\verify.ps1` checks the native Windows host, including standalone encoder extraction and media formats. Run `.\tools\benchmark.ps1 -Runs 1` separately to measure playback and two short video exports.
- To compare the preview modes on one Windows device, run `.\tools\benchmark.ps1 -Runs 1 -LowMemory` after the default benchmark. This selects Low memory in the temporary profile. Both runs check the same output sizes, audio duration and frame counts.
- `node tools/check-transfer.mjs` also checks two saves, downloads and server storage against a temporary loopback service.
- `.\verify.ps1` builds an isolated test executable. It generates fixtures from the included demo and checks playback, five exports, guest restrictions, account creation and login, Library save, local sync startup and QR decoding. It requires FFmpeg and ffprobe.
- `.\tools\test-android.ps1` builds a separately signed QA package with SDK Platform 36, Build Tools 36.0.0 and a JDK such as Temurin 21. It uses the bundled encoder archives. Use ANDROID_HOME and JAVA_HOME or pass -SdkDir and -JavaDir.
- Production releases require the maintainer’s offline Android credentials, reference APK and separate update key. See [Releasing Drift](RELEASING.md).

Private signing material, personal preferences, QA profiles and server storage are excluded. Use test builds for development. See **Notices.txt**, **Artwork.txt** and **android/ffmpeg-licenses/** for third-party notices and Android FFmpegKit information. The Windows executable includes FFmpeg 9.1 essentials, its GPLv3 license and the vendor's source and build information in the encoder cache. See [the Windows dependency notes](dependencies/windows/README.md).

## Verification scope

The following paragraph describes the original desktop session. For the updater use `node tools/check-ui.cjs --updates` after installing the optional dependencies in tools/. See [release verification](RELEASING.md) for the native checks.

The Windows test run decoded WAV, FLAC, MP3, 720p MP4 and 1080p MP4, including a custom GIF and a built-in scene. Android testing used an x86_64 emulator, including playback, MP3 and MP4 saving, and two-way transfers through the emulator gateway to a Windows test listener. A repeat sync transferred zero additional files. The APK was signed, verified and launched. Physical-phone performance, camera capture, your private network and live Discord approval still need confirmation on your devices.

