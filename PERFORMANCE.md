# Drift 2.0 performance checks

26 December 2026 · Surface Pro · Intel Core i5-7300U · Intel HD 620 · 4 GB RAM · Windows 10 IoT Enterprise LTSC 19044

## Findings

Windows finished both MP4 exports sooner in both pairs. Typical playback memory fell modestly. Playback was already close to the display's refresh rate. Neither version reported an audio underrun in the measured preview windows. The results do not establish a visible improvement in smoothness.

| Windows measure | Original | Optimized | Change |
| --- | ---: | ---: | ---: |
| Preview callbacks per second | 59.0 | 59.0 | Essentially unchanged |
| Frame interval, 95th percentile | 20.30 ms | 20.45 ms | +0.15 ms |
| Playback memory, median | 674.8 MiB | 650.2 MiB | −24.6 MiB |
| Playback memory, peak | 681.0 MiB | 665.5 MiB | −15.5 MiB |
| 720p export time | 75.17 s | 62.81 s | −16.4% |
| 720p export memory, median | 557.6 MiB | 557.0 MiB | −0.6 MiB |
| 720p export memory, peak | 616.4 MiB | 632.5 MiB | +16.1 MiB |
| 1080p export time | 65.75 s | 50.73 s | −22.9% |
| 1080p export memory, median | 611.4 MiB | 588.3 MiB | −23.1 MiB |
| 1080p export memory, peak | 698.6 MiB | 646.9 MiB | −51.7 MiB |

Each entry averages two run-level statistics. Memory is sampled private committed memory for Drift plus its WebView2 process group. It excludes standalone FFmpeg, other applications and GPU allocations outside those processes. These figures do not measure total physical RAM. The mean 720p peak was higher in the new build. Its two peaks were 648.7 and 616.3 MiB. System load and cache state varied between trials.

## Method and raw observations

Run `.\tools\benchmark.ps1 -Runs 2` from the project root in a fresh PowerShell 7 shell. Close the development app first and let each run finish without competing builds. The script creates a new TEST profile and fixtures in each ignored bin/bench-* folder. It writes benchmark.jsonl and checks the 720p and 1080p MP4 metadata. For a future comparison, run the same harness against both versions.

- Captured the pre-change source before editing. Both variants used the same isolated native Windows host and sampler in the paired tests. The test build mutes output. User settings, accounts and recordings were excluded.
- Played the bundled demo through Slowed + Reverb for an eight-second measurement after warm-up. WebView2 viewport was 1358 × 854 CSS pixels at 2× scale. Used requestAnimationFrame intervals and AudioContext playback statistics. Both versions had one interval over 50 ms in the first pair and none in the second.
- Loaded the same five-second WAV fixture from the demo at two seconds. Rendered the same Neon Rush scene at 0.84× with the default effects and three-second tail. Measured from starting the export through completion, including audio processing and muxing. Both exports contain 269 H.264 frames at 30 fps with AAC. Unchanged targets are 5.5 Mb/s at 720p and 9.5 Mb/s at 1080p.
- Collected each phase's private bytes every 500 ms plus a final sample. Reversed build order for the second pair. Within each run 720p always ran first, so compare the same resolution between builds. The unexpected 720p vs 1080p ordering is not evidence that 1080p will be faster on other tracks.

| Execution order | Preview fps | Playback median / peak MiB | 720p seconds | 720p median / peak MiB | 1080p seconds | 1080p median / peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 · Optimized | 58.18 | 671.0 / 683.0 | 65.49 | 559.8 / 648.7 | 50.81 | 593.0 / 648.8 |
| 2 · Original | 58.81 | 706.0 / 706.9 | 69.75 | 556.1 / 612.8 | 64.69 | 605.3 / 715.2 |
| 3 · Original | 59.18 | 643.6 / 655.0 | 80.58 | 559.0 / 620.0 | 66.82 | 617.5 / 681.9 |
| 4 · Optimized | 59.91 | 629.4 / 648.0 | 60.14 | 554.2 / 616.3 | 50.64 | 583.5 / 644.9 |

Two earlier baseline diagnostics used a different, expensive process sampler with concurrent development activity. They ranged from 35.6–59.1 fps, 236–437 seconds at 720p and 109–180 seconds at 1080p. They are excluded from performance claims. On this laptop memory contention can dominate export time.

## Implementation and limits

- The live transparent lighting, particle and cat layer is capped at 1.5× on devices reporting 4 GB or less. That reduced its width from 1812 to 1359 pixels here, about 44% fewer pixels by area. The overlay can look slightly softer. Text, artwork, waveform, meter, UI timing and exported frame dimensions retain their original settings. No animations were disabled.
- The player reuses its reverb impulse, avoids redundant DOM updates and storage reads, batches spectrum paths and caches fixed cat shapes. For tracks of at least 30 seconds the inactive playback worklet releases its copied input during export and receives it again before returning control. This removes one whole-track copy during offline rendering. The timed five-second fixture does not measure that long-track saving.
- Windows reuses a 512 KiB WebView2 shared buffer with acknowledged writes. H.264 Annex B packets are batched without re-encoding. The encoder bounds pending frames, reuses buffers and waits for dequeue events where supported. The processed audio buffer can be collected after beat analysis. Android and older Windows runtimes retain encoded-message transport. The JPEG fallback remains available.
- Results cover short Windows fixtures. Full-length mixes, large GIFs, prolonged thermal throttling, Android runtime behavior and real Discord authorization still need device testing. Keep large background applications closed when rendering on 4 GB. Save frequently and avoid concurrent builds.

## Media and regression checks

The Windows suite decoded WAV, MP3, FLAC and both MP4s without errors. The saved GIF and built-in scene exports still showed animation. The strongest correlation between the rendered light and beat strength occurred at zero frames of offset in the 720p test. Video length exceeded audio by 14.3 ms, under one frame.

Decoded WAV and MP3 samples matched the previous Windows suite exactly. Across separate FLAC renders, 50 of 789,600 channel samples differed by one 16-bit step. Both resolutions in the second matched benchmark pair decoded to identical audio between builds. Other independently rendered AAC files differed, including between two original-build runs. This is evidence for preserved format, timing and processing on the fixtures, not a guarantee of bit-identical renders or a listening test.

The browser tests covered the long-track buffer release and restoration on the bundled demo, seven effects, 24 preset selections, animated layers, audio transport block boundaries, JPEG fallback, guest restrictions and Discord setup. The Android QA package was built separately. Runtime and camera testing require Android hardware or a supported emulator.

