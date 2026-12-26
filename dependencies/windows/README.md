# Windows FFmpeg dependency

The checked archive contains the original static x64 executable, LICENSE and README.txt from [Gyan FFmpeg 9.1 essentials](https://www.gyan.dev/ffmpeg/builds/), a Windows build provider linked by the [FFmpeg download page](https://ffmpeg.org/download.html). The vendor README identifies [the upstream revision](https://github.com/FFmpeg/FFmpeg/commit/74e4393595) and the GPLv3 build options. This is a private development copy. Before distributing the binary to others, review [FFmpeg licensing](https://ffmpeg.org/legal.html) and arrange corresponding source for the exact GPL build, including its dependencies and build scripts. This project does not contain a complete source distribution for that build.

- The encoder ZIP SHA-256 is `0FDDA205AA2BB6373F3B9284A79CE9A7868DFB3405626D2FDD7C421DD45A0954`.
- The FFmpeg executable SHA-256 is `ED8F66CB877087A96F5BBB40A2944F0E764F2AD8870D5CB647360D912E62BC07`.

Keep this ZIP with the source tree. The build checks its hash before embedding it as Drift.FFmpeg.zip. The native host validates the decoded binary on first use and after a cache timestamp change. It launches the executable as a separate process. Neither ffprobe nor ffplay is shipped. The verification scripts use local FFmpeg and FFprobe tools outside the app.

When updating the vendor build, confirm its source, GPL notices, architecture, version and codecs. Place only ffmpeg.exe, LICENSE and README.txt at the root of a fresh ZIP. Update the archive name and hash in build.ps1 and the binary hash in Drift.cs, then run build.ps1 and verify.ps1. Recheck cold startup, private cache recovery, audio import and all exports.
