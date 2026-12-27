# Releasing Drift

The canonical stable feed is [HavocProtocol/Drift](https://github.com/HavocProtocol/Drift/releases). Use a trusted Windows signing machine, PowerShell 7 and the dependencies in the README. Keep credentials out of source control, GitHub build jobs, logs and release assets. Review the exact source and binaries before signing.

## Build and check

1. Increment the assembly version in `Drift.cs`, the About text in `ui/app.js`, and both version fields in `android/AndroidManifest.xml`. Use three numeric components and an increasing Android version code. The iPhone build uses these same version fields. Use a new immutable tag for every published build.
2. Run `.\build.ps1`, `.\verify.ps1`, `.\tools\test-android.ps1`, and `node tools/check-ui.cjs --updates`. The last command needs the optional packages in `tools/`. QA builds do not install production updates. Test on a Windows machine and a real Android phone before a broad rollout.
3. Verify the original release identity using `.\tools\verify-signing.ps1`. This requires the original reference APK and private pair in the maintainer's local backup. Missing or mismatched material stops the release. Never regenerate or substitute a key.
4. Run `node tools/check-ui.cjs --ios`. Review and push the exact release sources to main. The [iOS workflow](ios/README.md) compiles a device IPA and runs simulator checks. Run `.\android\build-android.ps1`, then `.\tools\prepare-release.ps1`. The latter uses GitHub CLI to retrieve the matching iPhone build or dispatch the workflow if needed. It validates the IPA before signing the Windows and Android record. It requires the existing Windows user’s DPAPI-protected update signing key and matching public modulus in `update-public.txt`. Back up the signing environment securely. A copy of a DPAPI file alone cannot provision a different machine.
5. Run `.\tools\test-update.ps1`. This verifies both native clients against the release record, including negative cases and a temporary Windows replacement with rollback.
6. Tag the exact tested commit `vMAJOR.MINOR.PATCH`. Attach `Drift.exe`, `Drift.apk`, **`Drift.ipa`**, `Drift.update` and `SHA256SUMS.txt` from `bin/release` to a **draft** GitHub Release. Label the IPA as unsigned and requiring personal signing. Include corresponding dependency sources, build information and notices. Check each uploaded SHA-256 digest against the local file. Publish the complete release as the latest stable version, then run `.\tools\test-update.ps1 -Live` and check the public IPA download against the expected hash. Never upload the debug APK, simulator app, provisioning profile or any key. Do not repurpose a published tag.

## iOS updates

The iPhone build checks GitHub’s public latest release metadata for a newer stable version with the expected `Drift.ipa` asset. It opens that tag in Safari. Verify the IPA against SHA256SUMS.txt and sign before installation. The existing signed Drift-v1 record covers Windows and Android only.

## Windows and Android update protocol

Clients fetch [Drift.update](https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.update) without GitHub credentials. Eight ASCII lines contain a format marker (`Drift-v1`), version without the v, Android code, Windows byte count, Windows SHA-256, Android byte count, Android SHA-256 and base64 signature. The signature covers the first seven lines including their LF terminators. Hashes are lowercase hexadecimal. RSA-3072 PKCS#1 v1.5 with SHA-256 authenticates this record independently of the APK signer. Only the pinned repository’s matching versioned release can supply the download. Version checks prevent rollback. The user confirms updates, and each file is streamed with a 256 MiB limit.

GitHub provides the complete binaries. Drift replaces the installed app without a manual download. This protocol does not patch individual bytes. Invalid records, offline checks, incomplete downloads and hash mismatches leave the installed app in place. The Windows backup is alongside the EXE. To revert manually, close Drift, retain the new file separately and rename the desired backup to Drift.exe. Android installation and consent are controlled by the system.

Forks need their own repository URLs, update key, Android package and signer, Discord registration and service configuration. Do not point unrelated builds at production update infrastructure.
