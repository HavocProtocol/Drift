# Source and notices

Drift's own code is available under [GPL version 3](LICENSE). See the source archive attached by GitHub to the matching release tag. This repository includes the build scripts, actual pinned dependency packages, interface, backend, tests, artwork and demo assets used to produce the builds. Third-party software, fonts and other materials retain their own notices and licenses.

## Windows

The Windows host runs FFmpeg as a separate executable. It embeds the x64 static 9.1 essentials build from [Gyan’s FFmpeg builds](https://www.gyan.dev/ffmpeg/builds/) under GPLv3. The [dependency directory](dependencies/windows/) contains the exact encoder package, configuration information in its README.txt, license and checksums. The unpacked build identifies [upstream FFmpeg revision 74e4393595](https://github.com/FFmpeg/FFmpeg/tree/74e4393595cf2b5857f0da925c4e0dd74ea306e5). [Download the source archive](https://github.com/FFmpeg/FFmpeg/archive/74e4393595cf2b5857f0da925c4e0dd74ea306e5.tar.gz). The vendor maintains a [build support repository](https://github.com/GyanD/codexffmpeg). The upstream archive alone does not include the complete vendor toolchain and external library source trees.

The [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/) libraries under lib are supplied by Microsoft. The application uses the separately installed Windows WebView2 Runtime and .NET Framework. See [Notices.txt](Notices.txt) and the [Microsoft terms](https://www.nuget.org/packages/Microsoft.Web.WebView2/License).

## Android

Drift uses [FFmpegKit 6.1.4 for 16 KiB pages](https://central.sonatype.com/artifact/io.github.jamaismagic.ffmpeg/ffmpeg-kit-main-16kb/6.1.4). The AAR is stored as [small.zip](dependencies/android/small.zip). Its bundled notices identify the GPLv3 build, including x264 and x265. The APK includes those notices under assets/ffmpeg-licenses. [Read them in the repository](android/ffmpeg-licenses/).

- [Matching FFmpegKit release](https://github.com/JamaisMagic/ffmpeg-kit-16KB/releases/tag/ffmpeg-kit-android-2025-12-13T10-08-26) (main NDK r27 AAR SHA-256 matches the bundled archive). [Source and build scripts](https://github.com/JamaisMagic/ffmpeg-kit-16KB/tree/813c119dd520ff5a05ea23d9c87e4fcff3f1fb2f), [16 KiB workflow with build flags](https://github.com/JamaisMagic/ffmpeg-kit-16KB/blob/813c119dd520ff5a05ea23d9c87e4fcff3f1fb2f/.github/workflows/android-build-scripts-16kb.yml) and [external source revisions](https://github.com/JamaisMagic/ffmpeg-kit-16KB/blob/813c119dd520ff5a05ea23d9c87e4fcff3f1fb2f/scripts/source.sh).
- [Smart Exception Java 0.2.1](https://repo.maven.apache.org/maven2/com/arthenica/smart-exception-java/0.2.1/) and [Smart Exception Common 0.2.1](https://repo.maven.apache.org/maven2/com/arthenica/smart-exception-common/0.2.1/)

Use [the Android build script](android/build-android.ps1) for checksums, native architectures, compilation and packaging. The public checkout can build an isolated test APK. Signing keys and live data are excluded.

## iOS

The iPhone host uses Apple’s system frameworks and [LAME 3.100](https://github.com/arthenica/lame/tree/RELEASE__3_100/lame) for MP3 export. The unmodified [source tarball](dependencies/ios/lame-RELEASE__3_100.tar.gz) includes its COPYING file. The package contains the same text in LAME-LICENSE.txt. [Build instructions](ios/README.md) and the encoder configuration and wrapper in ios/ allow rebuilding with a modified library.

## Shared interface

See [Notices.txt](Notices.txt) and [Artwork.txt](Artwork.txt) for Signalsmith Stretch, fonts, icons and creative assets.
