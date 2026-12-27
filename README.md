# Drift

Drift is a remix studio for Windows, Android and iPhone. Start with the included track, **Midnight Drive**, or open a song of your own.

Drift's own application and server code is licensed under the [GNU General Public License, version 3](LICENSE) (GPL-3.0-only). Third-party components retain their respective licenses. See [third-party sources and notices](THIRD_PARTY.md) and [artwork credits](Artwork.txt). The software license does not grant trademark rights.

## Install

**[Download the latest Windows EXE](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.exe)** · **[Download the latest Android APK](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.apk)** · [Release notes and checksums](https://github.com/HavocProtocol/Drift/releases/latest)

![Drift studio](previews/Drift-2-Studio.png)

### iPhone preview

The [Drift iOS workflow](https://github.com/HavocProtocol/Drift/actions/workflows/ios.yml) builds an ARM64 **unsigned** `Drift.ipa` for iOS 17 and newer. Open a successful run and download the **Drift-iOS** artifact. GitHub requires a signed-in account for workflow artifacts. The next complete release will also carry the IPA under [Releases](https://github.com/HavocProtocol/Drift/releases).

Extract the artifact and use an iOS signing and installation tool with your own Apple account. The IPA cannot be installed directly from a browser. Keep the same signing identity and bundle identifier for upgrades and keep your existing installation in place. Drift can open the matching GitHub release in Safari when a newer IPA is available. No Apple login or signing material belongs in the repository.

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

## Create your first mix

1. Press **Play**, then try **Presets**. Tap a row to listen, filter by mood, search the 24 presets, or mark favorites with a heart. **My presets** holds settings saved on this device.
2. In **Studio**, adjust speed, pitch, reverb, echo, bass, treble and stereo width. Double-click a slider to reset it. **Save preset** remembers the controls. **Save** keeps a rendered song or video.
3. Select **Visuals** to choose a scene or load a JPG, PNG, WebP or GIF. The background light, camera motion and scene details follow the audio. In **Settings**, toggle the beat effects, particles, spectrum and dancing headphone cat independently. Reduce motion simplifies the live preview and skips the opening sequence. The startup sound has its own switch.
4. **Export** works for guests and signed-in users. Choose MP3 at 320 kbps, WAV, FLAC, or MP4 at 720p or 1080p. MP4 is a 16:9 video with H.264, 30 frames per second and stereo AAC. It uses the processed audio to drive the animated scene, dancing cat and spectrum according to your selections. The interface is excluded. Reduce motion affects the preview only.
5. **Save** requires sign-in. It renders an MP3 or MP4 into **Library**. Tap a saved item to play it or use the download button for a copy. The library stores finished media. Keep original tracks and presets if you want to remix them later.

On a phone, the folder opens a track, the disk saves to Library and the arrow exports to a file.

Drift renders the full track. Playback volume and mute only affect monitoring. Echo and reverb add three seconds for decay. Keep tracks under 20 minutes on Windows and 10 minutes on Android. Longer or high-resolution mixes use substantial RAM and temporary disk space. Keep the app in the foreground while rendering. Try 720p on a phone first.

## Android controls

Play a track and swipe down to open Android’s media controls. Tap the player to return to Drift. The system decides how many buttons to show. When a track is paused for two minutes, Drift releases the media session. The app also stops the session when you remove its task from Recents.

**Settings → Reopen last track** is on by default. Android remembers read access to the most recently opened source track when its file provider supports it. The track reopens paused at the beginning. Turn the setting off to forget the selection. If the file moves or the provider revokes access, select it again with **Open track**.

To sign in, approve Discord in your browser and tap **Return to Drift**. You can also switch back through Recent apps. If you stop partway, use **Cancel sign-in** in Drift before trying again.

## Desktop controls

- Select the **mini player** icon just left of the account icon for a floating, always-on-top player. Drag its background to move it. Use the top-right expand button to return to Studio.
- Enable **Settings → Minimize to system tray**, then minimize Drift. Find the Drift icon in the Windows notification area or its overflow menu. Double-click to restore or right-click for playback, mini player and quit. Closing the app exits it.
- **Space** plays or pauses. **B** compares the original. **F** toggles focus. **L** loops. **M** mutes. **Q** opens the queue. The arrow keys skip ten seconds. **Ctrl+O** opens a track and **Ctrl+E** exports.

## Accounts and two-way sync

In builds connected to Drift Home, **Continue with Discord** automatically registers your account with the server shown on the sign-in screen. Drift Home uses your Discord access token to verify the sign-in and stores your Discord ID, current username, and first and latest connection times. The server administrator can see these details. Signing in again updates the same account and preserves your plan. You can remix and export as a guest.

Signing in does not upload recordings. **Account → Drift Home → Sync library** is a separate action. The server operator can access uploaded mixes. If the server is unavailable, local sign-in still works and Drift retries automatically while you stay signed in. You can also choose **Retry connection** under Drift Home. Signed-in sessions end when the app exits. Email sign-in is currently unavailable.

1. Select the account icon or open **Library** and choose **Continue with Discord**. Sign in to Discord in your browser if prompted. Approve the identity request and return to Drift. Both builds include the application ID. Use the same Discord account on Windows and Android. **Email and password sign-in and registration are temporarily unavailable.** Existing local accounts and their separate libraries are preserved. Guest remixing and file export remain available.
2. Connect both devices to the same trusted private network. On the signed-in PC, choose **Library → Sync → Enable local sync**. Keep both apps open. If Windows requests firewall access, allow it only for your private network. Drift listens on the displayed private IPv4 address on TCP port 43829.
3. On Android, choose **Library → Sync → Scan pairing QR** and take a close, centered photo of the code. Check the PC address and tap **Sync now**. If the camera cannot decode the QR, enter the displayed address and private pairing code manually. Keep the code private. It is valid for one pairing.
4. Check Library on each device. Drift copies missing MP3s and MP4s in both directions over TLS. While the apps are open, signed in and connected, Android checks roughly once a minute. Existing copies stay in place and deletions do not propagate. Songs in your queue, source tracks, settings and presets stay local.
5. After restarting Drift, sign in again and re-enable sync on Windows. On a previously paired phone, leave the code blank to reconnect. Update the address if it changed. **New pairing code** lets you replace a phone. One phone can be paired per Windows profile. **Turn off sync** revokes the phone pairing. **Forget this PC** clears it on the phone.

If sync fails, check the identity, the PC address and the network first. Guest Wi-Fi may isolate devices. A VPN or other adapter can change the address Drift selects. Avoid exposing the sync port to the internet. A copied library is a convenience, so export important mixes separately before uninstalling the Android app or clearing its data.

### Configure Discord

**For the Drift maintainer only.** Drift is already registered for both platforms. Keep this exact URL under **OAuth2 → Redirects** in the [Discord Developer Portal](https://discord.com/developers/applications). The callback runs locally on the device running Drift.

`http://127.0.0.1:43827/callback`

The numeric **Application ID** from **General Information** is stored as text in the `content` attribute of the `discord-application-id` meta tag in `ui/index.html`. If the registration changes, update that value and rebuild both platforms. Both embed this file and ignore older per-device IDs. An empty or malformed ID disables Discord sign-in. Keep all secrets out of the project. The preserved releases still use the previous setup screen.

Keep Drift open until the browser says to return. A redirect mismatch usually means the scheme, host, port, path or trailing slash is different. A listener error may mean another login is using TCP port 43827.

Drift uses the [Discord OAuth2 authorization code flow with S256 PKCE](https://docs.discord.com/developers/topics/oauth2#pkce) and the identify scope. No bot, client secret, hosting, or token entry is needed. Discord permits this initial code exchange for public and confidential clients. Drift signs in again after restart and does not use a refresh token. Live approval still needs testing with a registered application.

## Optional Drift Home server

Open [the phone setup guide](server/Phone-Setup.html) or [the server instructions](server/README.md). The public release has a pilot endpoint configured. Direct local library sync stays available. For your own deployment, configure your HTTPS origin before building.

## Storage and builds

Windows stores extracted files, settings and account libraries under `%LOCALAPPDATA%\Drift`. Android uses private app storage. Passwords are checked with salted PBKDF2-SHA256 verifiers. App sign-in controls access through the interface. Media files are not separately encrypted at rest. Protect access to the Windows user account and phone.

For developers, extract the source ZIP and run the following in PowerShell 7 on Windows.

- `.\build.ps1` builds `bin\Drift.exe` with the .NET Framework x64 compiler and bundled WebView2 SDK libraries.
- `.\verify.ps1` builds an isolated test executable. It generates fixtures from the included demo and checks playback, five exports, guest restrictions, account creation and login, Library save, local sync startup and QR decoding. It requires FFmpeg and ffprobe.
- `.\tools\test-android.ps1` builds a separately signed QA package with SDK Platform 36, Build Tools 36.0.0 and a JDK such as Temurin 21. It uses the bundled encoder archives. Use ANDROID_HOME and JAVA_HOME or pass -SdkDir and -JavaDir.
- Production releases require the maintainer’s offline Android credentials, reference APK and separate update key. See [Releasing Drift](RELEASING.md).

Private signing material, personal preferences, QA profiles and server storage are excluded. Use test builds for development. See **Notices.txt**, **Artwork.txt** and **android/ffmpeg-licenses/** for third-party notices and Android FFmpegKit information. The Windows executable includes FFmpeg 9.1 essentials, its GPLv3 license and the vendor's source and build information in the encoder cache. See [the Windows dependency notes](dependencies/windows/README.md).

## Verification scope

The following paragraph describes the original desktop session. For the updater use `node tools/check-ui.cjs --updates` after installing the optional dependencies in tools/. See [release verification](RELEASING.md) for the native checks.

The Windows test run decoded WAV, FLAC, MP3, 720p MP4 and 1080p MP4, including a custom GIF and a built-in scene. Android testing used an x86_64 emulator, including playback, MP3 and MP4 saving, and two-way transfers through the emulator gateway to a Windows test listener. A repeat sync transferred zero additional files. The APK was signed, verified and launched. Physical-phone performance, camera capture, your private network and live Discord approval still need confirmation on your devices.

