# Drift

Drift is a remix studio for Windows and Android. Start with the included track, **Midnight Drive**, or open a song of your own.

Visit the [Drift website](https://drift-home.taild3d561.ts.net/) for the interactive demo, scenes and downloads. The [latest stable release](https://github.com/HavocProtocol/Drift/releases/latest) is 2.9.1.

## Try the simpler Studio in the development build

1. Open music or play **Midnight Drive**. Pick a sound and use **Hear original** and **Hear mix** to compare. Switch back to **Hear mix** to export with your effects on.
2. Use **Trim** to select a clip and fade its ends. For a second recording, open **Mix tracks** and choose **Add audio file**. To add lyrics or text, open the video editor.
3. Choose **Projects → Save** to edit again later. Choose **Export → Audio** for a song or **Export → Video** for an MP4. Both exports work without signing in.

Search for a task with the magnifying glass in Studio or press **Ctrl+K** on Windows. Try “fade”, “lyrics” or “sleep timer”. Use **All tools** inside an editor for its detailed settings, or turn on **Settings → General → Show all controls** to keep them visible by default.

## What's new in 2.9.1

Join the [official Drift Discord](https://discord.gg/nPRphW9428) for mix feedback, challenges and collaborations. On Windows or Android, open **Settings → About → Join the official Drift Discord** or use the button in **Community**. The website has a Discord button in the header. Joining the server is optional and separate from signing in to Drift.

## What's new in 2.9.0

All features are free on Windows and Android. Edit and export as a guest, or sign in with Discord for your library and community tools. Save a checkpoint before editing a project on another device.

- **Studio** puts Edit, Mixer and Video together. On phones Save sits beside them. Scroll down to adjust the effects while using the compact playback bar. Tap the track title to return to the waveform. Settings has section shortcuts.
- **Editing** lets you drag the edge of a selection or snap to a nearby zero crossing. Focus the waveform and use Left or Right to adjust the start by 1 ms. Shift adjusts the end, Ctrl sets a 10 ms step and Alt sets a 100 ms step.
- **Queue → Edit a full recording** reads one local file in 30-second windows, up to two hours. Select source ranges to keep or remove, undo cuts, audition up to 15 seconds, fade both ends and export an audio copy. Keep Drift open and allow space for temporary files. Closing discards these decisions. Studio effects and project history are separate from this editor.
- **Mixer → Effects** adds monophonic pitch correction, adjustable sidechain compression, automatic ducking, tempo tremolo and bit-depth reduction. Try the experimental stereo spectral focus or its complementary backing track. Centered instruments can remain with vocals. The effect runs locally without a trained model.
- **Video** adds independent visualizer and cat layers, draggable keyframes, scene transitions, lyric effects and more font controls. Projects can embed one supported local font up to 2 MiB. Only share fonts and media you have permission to redistribute.
- **Projects** can resume a named autosave, compare checkpoints, restore selected settings, resolve conflicts and manage invitations. Autosaving needs playback restoration enabled. Reusable templates stay on this device and omit source recordings, lyrics and personal files.
- **Community** adds For you, private lists, in-app notifications and challenges with the updated Home server. In-app playlist playback loads one item at a time, up to 32 MiB on Android or 64 MiB on Windows.
- **Performance** shows local startup, frame gap and audio clock counters. The hosts prepare scene artwork during packaging and can reopen after a renderer failure. Automatic quality adapts the live preview. Export dimensions and audio sample rate are unchanged.
- **[Drift Home](server/README.md)** adds dashboard performance history, disk projections, moderation holds, isolated restore drills and optional HTTPS health alerts. External delivery is off by default.

For the isolated UI checks, run `node tools/check-ui.cjs --29` after installing the optional browser dependencies. The workflow also exercises earlier project files, sync and exports.

## What's new in 2.8.0

All features are free on Windows and Android. Use guest mode to edit and export on your device. Signing in with Discord connects your saved library to [Drift Home](server/README.md). You choose which projects to sync and whether to include their source media.

### Keep working across devices

- Check **Account → Transfers** for the last fully successful sync, the current file, transfer direction, progress and retry information. A network change wakes automatic sync. Wi-Fi-only copies still wait for a suitable connection.
- Project downloads keep verified parts on this device. Drift requests missing parts on reconnection. Newer Home servers keep concurrent project uploads separate. Conflicting versions can leave a separate local project so you can check your changes before sharing again. Open Drift on a stable connection to finish project transfers.
- Use **Track queue → Open a section of a long recording → Continue through the recording** for bounded playback. Choose a window from 15 to 120 seconds. Drift schedules the next window in advance, keeping a single entry in the queue. Edits, loops, exports and project saves operate on the current window. Applying an edit stops automatic continuation. Open a new section to jump to an exact time in the original recording. A slow source can introduce a pause at a boundary. Android may stage a copy of the source in private temporary storage.

### Mix and export layers

- In **Edit audio → Multitrack**, select a clip and open **Layer effects**. Use the five EQ points or enter precise frequency, gain and Q values. Try the compressor, adjust the threshold, ratio, knee and timing, and use the limiter last for peak control. Use the arrows to reorder the chain. It applies to all clips on that layer. The limiter controls sample peaks at its position in the chain. Check the combined mix for overload.
- **Reverse, stutter & separation** adds clip reversal, tempo subdivisions, pan curves and an offline stereo experiment. Center takes the common signal, often including vocals, bass and drums. Sides subtracts the center and may silence mono audio. It does not identify individual instruments. Use **Layers, tempo, loops & mastering** to pick a loudness target, then **Normalize master**. Values are estimates.
- **Export layers as WAV stems** saves a ZIP with one stereo WAV per audible layer. Files start together, include layer processing and master gain, and precede the Studio effects. Levels above full scale are reduced per file. The separate export can require substantial temporary disk space.

### Video and background work

- **Visuals → Design your visual** changes the cat’s fur, hoodie and headphone colors. **Video creator** adds Silk waves, Double helix and Prism halo. Save a visualizer template, set beat shake, try the new line motion options or use Sine, Exponential and Hold on keyframes. MP4 layouts cover vertical, square and widescreen sizes. The thumbnail designer previews the current frame with optional title, subtitle and shading. Save a JPEG without adding the cover text or guides to the rendered video.
- Video export offers Automatic, Efficient and Fast render profiles. Drift probes compatible H.264 configurations and falls back when an encoder fails. Device capability and available memory limit actual speed. Use Efficient and 720p if a device struggles.
- On Android, begin a render with Drift visible. Allow notifications for progress and pause, resume or cancel controls. A foreground service supports screen-off work. Thermal and battery conditions can pause rendering. The OS or device manufacturer may suspend the WebView or stop the process. Pause takes effect between steps. Return to Drift for the final ZIP picker.
- Leave playback restoration enabled for recovery. Reopen the original mix and choose **Export → Restore settings** for a matching interrupted video. Choose the destination again. Drift verifies media and render settings before reusing completed segments. Changing settings or clearing storage can invalidate progress.

### Developer checks

Use a separate Windows preview with `./build.ps1 -Preview` and the Android QA package with `./tools/test-android.ps1`. Run `node tools/check-ui.cjs --28`, `node tools/check-ui.cjs --community`, `node tools/check-export28.cjs --browser` and `node --test server/sync28.test.mjs tools/check-sync28.cjs server/community28.test.mjs`. The isolated Windows transfer test also checks the WAV stem archive. Compare default runs of `./tools/benchmark.ps1` on the same machine. Use `./tools/benchmark.ps1 -Seconds 15 -Runs 2` for a longer comparison with the same source, codec and frame-rate checks. Keep the laptop otherwise idle. Hardware, lock-screen export, real network changes and multi-device behavior require physical testing.

## What's new in 2.7.0

All tools remain free on Windows and Android. Open a section of a long recording, recover interrupted video exports and compare project versions. Sign in with Discord for optional library sync and private feedback. Self-hosters need the matching Drift Home upgrade for the new online features.

### Connection and transfers

The Account indicator and Settings show connection status. Drift uses the public announcement endpoint and ordinary sync results to detect failures and reconnect. The [private dashboard](server/README.md) tracks service uptime, route checks, storage pressure and late backups.

Open **Account → Transfers** or the transfer view in Library for the file, direction, progress, retry time and reason for a delay. Up to 60 completed transfers are kept per account on this device. Wi-Fi only pauses automatic library copies on other networks. It does not disable sign-in, updates, community requests or manual local pairing. A VPN or second default route may prevent Drift from confirming Wi-Fi.

Keep a mix offline or choose **Make online only** to free device storage after a verified server match. Select the offline option again to download it. Library filters distinguish the copies. Review conflicting edits in Account and keep both versions when offered. A matching file can be reused within the same account while its name and edits stay independent. Resuming partial uploads, ranged downloads and server-side reuse require Drift Home 2.7. Older servers still support whole-file transfers.

### Longer recordings and low-memory editing

**Track queue → Open a section of a long recording** lets you set a start and length in seconds before picking a file. The encoder seeks to that interval. A project saved from it includes only the selected audio. Available duration is limited to the remainder of the recording and to 20 minutes on Windows or 10 on Android. Android can still need temporary disk space for the original file. Large standard imports show the estimated decoded memory cost.

Multitrack can keep secondary layers on disk. It displays compact peaks while editing, reads the required span of each active source for rendering and keeps the original sample precision. Existing project WAV files can be read directly. Unsupported storage providers fall back to ordinary in-memory editing. The main track, rendered mix and some analysis still require decoded audio in RAM. **Settings → Performance** shows recommendations. Preview quality can adapt under pressure independently of export settings.

### Exporting

- Save **Export profiles** to reuse format and quality settings. Reorder queued jobs, choose a subset and review **Recent exports** in the queue. History follows playback restoration and keeps the 20 most recent jobs per profile.
- **Run in background** collapses progress into a control while you browse inside Drift. Open it again to pause between steps or cancel. Editing stays locked during rendering. Keep Drift running, especially on Android where the system can suspend it.
- With playback restoration enabled, videos longer than 10 seconds keep verified eight-second segments. After interruption, reopen the same project, restore its media and choose the same export again. A matching job regenerates the audio and reuses valid video segments. Changes to audio, artwork, timing, export settings or encoder can require a fresh render. Completed queue files can also be reused. The operating system may reclaim cache files. Discard checkpoints from Settings to release space.

### Project files and review

Project details show missing files and storage by media type. Scan up to 50 audio sources directly in one folder. Drift only relinks matching names with verified content automatically. Replacements without a matching fingerprint require a separate choice. Review the impact on versions before proceeding. **Version history** compares changes and lets you restore a prior version in Studio or as a separate project. **Share a .drift file** previews package size and included or omitted media. Even edits-only packages include names, sizes and fingerprints.

On the updated server, leave timestamped notes and suggestions on shared projects. Use **Community → Mix feedback** with an approved mix link for a private listener and creator conversation. Project feedback belongs to the current collaboration. Replacing an invitation or ending access clears that feedback. Unpublishing a mix link clears its conversation. Review creator profiles, approved work and submission decisions in Community.

The community invite is independent of Discord sign-in. It stays inactive while the public `discord-invite` meta tag in `ui/index.html` is empty. Only insert an official public https://discord.gg/ invite for a server you manage. Rebuild both apps and the website package to use the same invitation.

### Development checks

The separate Windows and Android preview profiles can use the same live account as the regular app. Changes to synced content affect that account. Use local projects and guest exports for isolated tests.

Use PowerShell 7 and Node 24 with the dependencies in `tools`. Run `node tools/check-ui.cjs --27`, `node tools/check-ui.cjs --community`, `node tools/check-export27.cjs --journals --browser`, and `node --test server/test.mjs server/health27.test.mjs server/transfers27.test.mjs server/collab27.test.mjs tools/check-transfers27.cjs tools/check-collab27.cjs`. Run `node tools/check-transfer.mjs` on Windows for WebView2, the bundled encoder, interrupted video resume and loopback transfers. Use `./build.ps1 -Preview` and `./tools/test-android.ps1` for separate installations.

## What's new in 2.6.0

All tools, exports, account features and community features are free on Windows and Android.

### Projects

Use **Projects → Save** after applying the mix in Studio. The project contains decoded source audio, audio edits, mixer settings, automation, visuals, subtitle timing and export settings. Stored projects are separate for guests and each account. Browse thumbnails, search, assign a folder, mark favorites, rename or duplicate. Existing settings-only saves stay in Library.

With session restore enabled, Drift checks a named project for changes every five seconds and when the app goes into the background. Open its autosaved card after a restart. **Save point** keeps a version explicitly. The ten previous versions stay on that device. Press **Apply mix** before saving a multitrack arrangement. Unapplied timeline edits stay in the local editor draft.

**Share a .drift file** includes names, lyrics and edit instructions. Check **Include audio, artwork, video and fonts** to make a self-contained project using material you have permission to share. Native source tracks are saved as decoded audio, including the audio track of imported videos. The original source file path and original video footage are omitted. A custom video background is included if selected. Packages are limited to 256 MiB with up to 252 MiB of media. To reopen a file without media, choose **Projects → Import**, open the project and select the missing files.

Drift Home project sync is optional. Sign in before creating the project, open the project's Drift Home section and choose whether to include media. Changes to the latest version are sent when online. The other device can open that version and edit it. Media uploads require opt-in on each device. If a newer version arrives during editing, Drift preserves a separate local copy. Removing the server copy keeps a local copy. Older servers continue to handle the existing library, with project transfers pending until the service is upgraded.

### Audio and video

- In **Edit audio → Multitrack**, drag between layers, pinch or zoom the timeline, select multiple clips, copy, cut, paste and set a loop. Use up to eight layers and 32 clips, or four layers in low memory mode. Rename, color, resize and lock layers in the mixer. The meters estimate layer input peaks. Preview reports rendered sample peak and integrated loudness for audio at least 400 ms long. BPM and musical key are estimates.
- Stretch speed and pitch are independent. Tape speed affects both. Use **Automation points** to choose a control, add and drag points, and choose the curve to the next point. Other tools include tempo matching, loudness targeting with peak protection, balance, EQ, gate, de-essing, sidechain ducking, echo, beat repeat, tape stop and reverse reverb.
- **Video creator** includes a waveform timeline, scene clips, draggable timing edges, safe guides, layer duplication, visibility and locks, history, atmosphere effects, templates and keyframes. Lyrics support tap timing, translations, per-line motion and color, and export to SRT or enhanced LRC. The templates change visual and output settings. The Slowed and Nightcore looks leave the audio controls as set.

### Performance and export recovery

Under **Settings → Performance**, Automatic adjusts the live preview to memory pressure and measured frame rate. Use the performance panel to see free space, the audio budget, last encoder and local cache use. Native WAV imports stream into the editor's AudioBuffer. The worker computes waveform and beat data in four-second blocks. Full editing still needs decoded audio in memory. The single decoded WAV cache lasts for this app session. A new source replaces it.

**Export → Queue settings → Run all** creates a ZIP in order. Enable playback restoration and keep the sources in their original queue positions. Jobs save output settings and use the current mix and visuals. On interruption, reopen the same sources and project with the same edits before running again. Drift reuses completed files and restarts any unfinished output. The local checkpoint cache expires after seven days and Android may reclaim it earlier. Discarding checkpoints never removes exported files. Completion notices depend on notification permission and tray availability.

### Account and community

These tools appear when connected to Drift Home 2.6.0. Older servers support the existing library. Editing and local exports work offline.

- **Account → Account & security** shows mix and project storage, private photo and banner, device sessions and an account JSON download. Export original recordings and project packages separately. Enable settings on one device and choose **Use account settings & stay synced** on another. This includes favorites, scene captions, effects display, motion, playback and performance preferences. Files, device keys, Discord presence permission, playback position and saved login stay local.
- Optional authenticator verification protects account downloads, removals, sharing, photo changes, invitations and remote sign-out. Save the one-time recovery key privately. It disables verification when used. Remote sign-out acts on the selected installation at its next successful connection with an updated client. It leaves local files and Discord access intact.
- **Account → Community** lets you follow creators, favorite and like posts, apply presets and visual templates, or create a separate public alias. New submissions require approval. A mix link uses a synced file, stays out of search and can be forwarded or copied. **My posts & links** lets you unpublish. Use the report button for copyright or other concerns.
- For collaborative editing, open an already synced project and use **Create private invitation**. Share the single-use code privately with one editor who accepts under **Community → Join a shared project** within 24 hours. Both can save the latest revision. Invitees cannot delete the owner's project. Creating another invitation replaces existing access. This is asynchronous editing with conflict copies. Include only files you can share.
- Windows **Discord Rich Presence** is off by default and shows generic studio activity. Android can send an approved link to Discord through the share sheet. The website loads the public preset catalog only when someone clicks **Browse free presets**.

### Development and verification

Run `node tools/check-ui.cjs --next` for streaming and recovery, `node tools/check-ui.cjs --community` for two clients and a private dashboard, and `node tools/check-ui.cjs --26` for project, timeline and video checks. Use Node 24 and the browser dependencies in `tools`. It uses temporary browser profiles and a loopback Drift Home service with simulated Discord authorization. Run `node server/test.mjs` to verify compatibility, quota, isolation, recovery and project transfers. The Windows preview uses `./build.ps1 -Preview` and an isolated profile. The Android preview uses `./tools/test-android.ps1` and the separate QA package. Keep the regular installations in place.

## What's new in 2.5.0

All editing and export tools remain free on Windows and Android.

- **Settings → Performance** adjusts preview quality and battery use. Automatic mode uses a device memory estimate. Low memory reduces preview work and limits advance loading. Start with 720p on a 4 GB laptop. Windows and Android can prefer a hardware video encoder when supported.
- **Edit audio → Multitrack & automation** combines up to four source files and 32 clips. Drag, split, duplicate, trim, crossfade, set markers and snap to beats. Mute or solo clips, match approximate levels and check peaks with Preview mix. Volume, pan, tape speed and reverb can change from start to end. Tape speed also changes pitch. Other effects include EQ, 8D rotation, tremolo, vibrato, phaser, flanger, vinyl flutter, tape saturation, bitcrusher and telephone. Apply the mix to use it in the studio. In low memory mode, the arrangement including effect tails can last five minutes, with eight minutes of source audio in total.
- **Visuals → Video creator** previews landscape, portrait and square layouts. Drag text or artwork, set ending positions and sizes, add a record or cassette, load a font, cycle through scenes or pick an extra visualizer. Import LRC or SRT files or add lines at the playhead. Karaoke sweeps across each timed line. Save a thumbnail or choose the matching frame size in Export.
- **Export** adds clip ranges, size estimates and selectable bitrates. Video supports 24, 30 and 60 fps. AAC audio uses an M4A container. Windows also offers WebM with VP9 and Opus. Pause and resume work between render steps, before final encoding. Device support and available storage affect the largest usable frame size.

With playback restoration enabled, Drift rebuilds the last applied mix from the original queue when it reopens. Keep the same files available. Unapplied layer edits, the current video design and up to ten export settings stay on this device. Reopen Multitrack to review the draft. Reopen custom images and fonts after restarting. The design applies across tracks until you clear it. Queued jobs use the current mix and ask for a destination when opened. Interrupted exports restart from the beginning. Save a rendered mix to share the result through your library.

**Multitrack** keeps up to 40 undo and redo steps while the panel is open. Removing the last clip for an extra source frees its slot. Keep the source in the queue so Undo can reload it. Reordering the queue moves saved export settings and the current draft with their source tracks. If you remove a required track, create a new export job after adding it back.

In Video creator, **Album art** appears when a supported track has an embedded cover. **Word glow** follows inline word timestamps in enhanced LRC files. It divides a line evenly when it has only line timing. Use **Line sweep** for continuous highlighting. The creator stays on the current track when the preview ends.

## 2.4.0 features

- **Queue → Playback settings** offers repeat, shuffle, gapless transitions, crossfade, a sleep timer and an A–B loop. Drag rows or use the arrow controls. Recent selections and playback state resume paused. Up to 50 file references are kept on the device. Disable the reopen setting to forget them. A provider can deny persistent access or move files. The first 1.5 MiB of supported files can supply ID3v2.3/2.4 title, artist, album and JPEG or PNG artwork. Long tracks on low-memory devices can use ordinary transitions.
- **Edit audio** offers waveform zoom, scrolling, beat markers, tempo estimation, snapping, selection preview, trim and cut history, edge-silence removal, peak normalization and reverse. Preview plays the selected source interval. Apply edits to hear the processed result. Equalizer adds compression, peak limiting, distortion and chorus. Open a saved project to save the current state as another version. The original media remains local.
- **Visuals → Design your visual** adjusts colors, image filters, response to beats, particles, spectrum layout, dancer, caption and title or artist overlays. Choose the owl or the original headphone cat. Save looks locally or share a JSON preset. Custom media is excluded. Select MP4 to choose a landscape, short-form portrait, square or custom even-sized frame. Hardware support, RAM and available storage vary. Start at 720p on a 4 GB laptop.
- **Account → Drift+** shows verified membership and accepts one-time codes from a compatible server. Drift+ currently provides an optional account badge. There are no payments or restricted editing tools. Read [Premium Management](server/PREMIUM.md) for setup, migration, safety and validation. An older server can still sync compatible projects. Drafts with newer settings stay local until the server is upgraded.

Drift's own application and server code is licensed under the [GNU General Public License, version 3](LICENSE) (GPL-3.0-only). Third-party components retain their respective licenses. See [third-party sources and notices](THIRD_PARTY.md) and [artwork credits](Artwork.txt). The software license does not grant trademark rights.

## Install

**[Windows EXE](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.exe)** · **[Android APK](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.apk)** · [Release notes and checksums](https://github.com/HavocProtocol/Drift/releases/latest)

![Drift studio](previews/Drift-2-Studio.png)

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
4. **Export** works for guests and signed-in users. Choose MP3, WAV, FLAC, M4A or MP4. Windows also supports WebM. For MP4, choose 24, 30 or 60 fps and a size up to 2160p (4K). Drift uses the processed audio to animate the scene, dancing cat and spectrum. The interface stays out of the video. Reduce motion affects the preview only.
5. **Save** requires sign-in. It renders an MP3 or MP4 into **Library**. Tap a saved item to play it or use the download button for a copy. The library stores finished media. Keep original tracks and presets if you want to remix them later.
6. Open two or more of your tracks. In **Track queue** or **Export**, choose **Batch export**. Pick 2–50 tracks and a format. Drift processes them sequentially using the same effects and visual. Only the current track uses its cuts, trim and fades. Both platforms save one ZIP. Batch exports stay on your device.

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
- Edits queue locally during outages. Resolve conflicting edits from **Account**. The Library shows progress for the current file. Windows can sync while minimized or in the tray. Android can schedule library transfers subject to OS, network and battery limits. Open the app for immediate sync.
- Use **Account → Profile & devices** for your display name, bio, recent devices and permanent account deletion. This deletes live server data and blocks automatic re-registration. Keep separate copies of your work. See the [operator guide](server/README.md) for retention and recovery.

### Optional direct pairing

- On a trusted private network, choose **Account → Pair a phone → Show pairing QR** on Windows. Keep both apps open. Windows listens on the displayed private IPv4 address on TCP port 43829. Keep this port private.
- On Android, open **Account → Pair with Windows → Scan pairing QR**. Allow camera access and center your own PC code. Drift decodes it locally and connects automatically. You can also enter the address and one-time code. The devices must use the same account.
- Previously paired phones check for changes while open. After a PC restart, enable the listener again. **Stop pairing** revokes the stored PC pairing. **Forget this PC** removes the link on the phone. Direct pairing is independent of account storage and works without a configured Home service.

### Configure Discord

**For the Drift maintainer only.** Drift is already registered for both platforms. Keep this exact URL under **OAuth2 → Redirects** in the [Discord Developer Portal](https://discord.com/developers/applications). The callback runs locally on the device running Drift.

`http://127.0.0.1:43827/callback`

The numeric **Application ID** from **General Information** is stored as text in the `content` attribute of the `discord-application-id` meta tag in `ui/index.html`. If the registration changes, update that value and rebuild both platforms. Both embed this file and ignore older per-device IDs. An empty or malformed ID disables Discord sign-in. Keep all secrets out of the project. The preserved releases still use the previous setup screen.

Keep Drift open until the browser says to return. A redirect mismatch usually means the scheme, host, port, path or trailing slash is different. A listener error may mean another login is using TCP port 43827.

Drift uses the [Discord OAuth2 authorization code flow with S256 PKCE](https://docs.discord.com/developers/topics/oauth2#pkce) and the identify scope. No bot, client secret, hosting, or token entry is needed. Discord permits this initial code exchange for public and confidential clients. The native clients store the session under Windows DPAPI or Android Keystore encryption. For renewal without an embedded secret, enable **Public Client** in the Discord application’s OAuth2 settings. See [Discord’s refresh-token instructions](https://docs.discord.com/developers/topics/oauth2#refresh-token-exchange-example). Drift requests renewal from Discord when necessary. Refresh credentials stay on the device.

## Optional Drift Home server

Open [the phone setup guide](server/Phone-Setup.html) or [the server instructions](server/README.md). The public release has a pilot endpoint configured. Direct local library sync stays available. For your own deployment, configure your HTTPS origin before building.

## Website

The standalone site in `web/` uses Node.js and serves only the listed public assets. In PowerShell 7 with FFmpeg available, run `$site = .\tools\package-site.ps1` and then `node tools/check-site.cjs $site` with the optional browser test dependencies installed. Deploy the resulting `$site.zip` separately from Drift Home. Use `node server.mjs` in the expanded directory with the host's assigned `PORT`. The website package uses the same public Discord invite as both apps.

## Storage and builds

Windows stores extracted files, settings and account libraries under `%LOCALAPPDATA%\Drift`. Android uses private app storage. Passwords are checked with salted PBKDF2-SHA256 verifiers. App sign-in controls access through the interface. Media files are not separately encrypted at rest. Protect access to the Windows user account and phone.

For developers, extract the source ZIP and run the following in PowerShell 7 on Windows.

- `.\build.ps1` builds `bin\Drift.exe` with the .NET Framework x64 compiler and bundled WebView2 SDK libraries.
- `.\build.ps1 -Preview` builds `bin\Drift-Preview.exe` with an isolated Windows profile and updates disabled. `.\tools\test-android.ps1` builds Drift Preview in the separate Android QA package. Stay signed out to try local editing with the demo. Signing in to either preview connects to the live service.
- `node tools/check-ui.cjs --25` tests the mixer, undo and redo, queued exports, caption recovery, the video creator and GIF timing in a temporary browser profile. It uses FFmpeg on PATH for a short animation fixture. Run `node tools/check-ui.cjs --24 resume` for queue and draft restoration with a simulated Android bridge. Run `.\tools\benchmark.ps1 -Runs 1` separately to measure playback and two short video exports.
- To compare the preview modes on one Windows device, run `.\tools\benchmark.ps1 -Runs 1 -LowMemory` after the default benchmark. This selects Low memory in the temporary profile. Both runs check the same output sizes, audio duration and frame counts.
- `node tools/check-transfer.mjs` also checks two saves, downloads and server storage against a temporary loopback service.
- `.\verify.ps1` builds an isolated test executable. It generates fixtures from the included demo and checks playback, six export formats, guest restrictions, Library save, local sync startup and QR decoding. It requires FFmpeg and ffprobe.
- `.\tools\test-android.ps1` builds a separately signed QA package with SDK Platform 36, Build Tools 36.0.0 and a JDK such as Temurin 21. It uses the bundled encoder archives. Use ANDROID_HOME and JAVA_HOME or pass -SdkDir and -JavaDir.
- Production releases require the maintainer’s offline Android credentials, reference APK and separate update key. See [Releasing Drift](RELEASING.md).

Private signing material, personal preferences, QA profiles and server storage are excluded. Use test builds for development. See **Notices.txt**, **Artwork.txt** and **android/ffmpeg-licenses/** for third-party notices and Android FFmpegKit information. The Windows executable includes FFmpeg 9.1 essentials, its GPLv3 license and the vendor's source and build information in the encoder cache. See [the Windows dependency notes](dependencies/windows/README.md).

## Verification scope

The following paragraph describes the original desktop session. For the updater use `node tools/check-ui.cjs --updates` after installing the optional dependencies in tools/. See [release verification](RELEASING.md) for the native checks.

The Windows test run decoded WAV, FLAC, MP3, 720p MP4 and 1080p MP4, including a custom GIF and a built-in scene. Android testing used an x86_64 emulator, including playback, MP3 and MP4 saving, and two-way transfers through the emulator gateway to a Windows test listener. A repeat sync transferred zero additional files. The APK was signed, verified and launched. Physical-phone performance, camera capture, your private network and live Discord approval still need confirmation on your devices.

