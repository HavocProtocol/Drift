# Drift Home · Private deployment

This is a self-hosted pilot for one trusted server and a small number of users. Windows and Android keep their existing local libraries and direct LAN sync. Phone readiness and private HTTPS have been checked. Public operation is untested. Do not launch a paid service from this build.

## What it does

- On Windows, Android and iOS, connected builds register each successful Discord sign-in automatically. The server verifies the Discord ID and username, preserves the first connection date and plan, and updates the name and last contact on subsequent sign-ins. This does not import past sign-ins, guest sessions or local accounts. Previously released clients still require manual linking or sync.
- The private dashboard checks for new accounts every 30 seconds while visible. Existing servers support automatic registration without redeployment. Use **Refresh** on older dashboards to reload the list.
- If Home is unreachable, local sign-in succeeds. Drift retries after delays of 15 seconds, one minute and five minutes, and on network recovery during the session. **Account → Drift Home → Retry connection** starts another attempt. Signing out cancels pending retries. Successful registration alone sends no library requests.
- **Sync library** links the account and copies missing, completed MP3 and MP4 mixes in both directions. Transfer one device at a time. To move a mix from Windows to Android, sync Windows, then sync Android with the same Discord identity. Both clients check the content hash before committing downloads. A failed transfer retries the entire affected file. Deletion does not propagate. A local deletion may be restored on the next sync.
- Sync is manual. It excludes raw tracks, queues, presets and settings. Start with a small test recording. Turn off the Windows LAN listener before using server sync. Do not run two sync jobs at once.
- The private dashboard shows usernames, Discord IDs, last contact, storage and the free or premium label. The date of first contact is available by hovering over last contact. Plan changes persist, with no payment or feature enforcement. Account data and files are per user. The administrator can read stored media on disk. There is no end-to-end encryption of server copies.

## Homedroid setup

On Homedroid 0.9.6.8-beta a redeploy can reuse the command and environment of the original readiness process. For an activation build only, after setting the verifier, use `node --check server.mjs && node server.mjs --activate-homedroid` as the build command with `node server.mjs` as the start command. This generates a private `.drift-runtime.json` in the new build directory with just the non-login verifier, origin, data path and client port. It applies to a stale production readiness process with the same data path and origin. No plaintext key is accepted by this build step. Never export this generated file. Use a clean ZIP and the ordinary syntax check for readiness tests. Recheck the actual health status after every deployment and verify admin access after a key change.

To check a new phone before entering secrets, run `node server.mjs --check-host` with only `DRIFT_DATA_DIR` and the assigned port. This checks the runtime, creates and removes an isolated SQLite probe in private storage, and returns `{"status":"setup"}` at `/healthz`. All other routes respond with 503. Once private HTTPS and the administrator verifier are configured, remove `--check-host`, redeploy and require `{"status":"ok"}` before connecting clients.

1. Use an up-to-date Homedroid installation and a dedicated web deployment from **Drift-Home.zip**. If the phone does not offer deploy-from-archive, unpack it into a private project directory and use the Node runtime. Never upload the Drift source directory or the Windows and Android builds. This ZIP contains only the backend, public application ID, dashboard, fonts and notices.
2. Choose Node.js 24 with built-in SQLite. In the runtime, `node -e "require('node:sqlite')"` must succeed. Node 22.13 or later with that module is sufficient. No npm dependencies or install step are needed. Use the archive root as the working directory and `node server.mjs` as the start command. The server uses Homedroid's PORT variable and otherwise defaults to 8091. It listens on 127.0.0.1 only. Use one instance per database and persistent internal storage, outside the deployed code and any shared web folder.
3. Configure the variables below using private deployment settings. Generate a random admin key with a password manager and retain it there. Never store the key in a client app or in the archive. Do not type the Discord client secret here.
4. Use a dedicated HTTPS origin on a network you control. Configure a trusted reverse proxy on the phone to route that hostname's root to the local app port. Terminate TLS using a certificate trusted by both devices. Use a private network or VPN for a first deployment. Restrict the dashboard and /admin/ to the administrator's network. Never expose Homedroid's management console, raw HTTP port, database or media folder to the internet. This service assumes HTTPS at the proxy. Do not serve its backend directly to clients.
5. Forward Authorization, Content-Length, X-Drift-Meta and X-Drift-SHA256 unchanged. Allow GET, PUT, POST and DELETE. Disable caching, body logging, sensitive header logging and upload buffering. Increase proxy timeouts and body limits for the configured media size. A proxy may short-circuit or limit large uploads. Keep the phone powered, allow background execution, and test a reboot and a connection while the screen is off.
6. Open `https://your-drift-host/healthz` and expect `{"status":"ok"}`. Then open the same host at `/` and enter your admin key. No sample accounts ship. The key is exchanged for a 20-minute session kept in page memory. Sign out after use. Restarting the service expires all sessions. Rotate the key in Homedroid settings and restart to revoke dashboard access.

| Variable | Value |
| --- | --- |
| DRIFT_ORIGIN | Required. Exact external HTTPS origin, lower-case hostname, no trailing slash, path, credentials or query. Use only an address you control. |
| DRIFT_DATA_DIR | Required. Absolute writable path to a persistent private directory on the phone outside the app, for example an isolated directory in your Homedroid app storage. Do not guess a shared Android storage path. |
| DRIFT_ADMIN_KEY_SHA256 | Preferred. Use the offline Admin Setup page on the laptop with a new 48-character random alphanumeric key saved in a password manager. Configure only the 64-character lowercase SHA-256 verifier. Use the original random key when signing in over HTTPS. Never use a human-chosen password with this option. |
| DRIFT_ADMIN_KEY | Alternative only on a secure configuration channel. Use 48 or more random URL-safe characters. Provide exactly one administrator variable. |
| PORT | Provided by the host. Defaults to 8091. |
| DRIFT_CLIENT_PORT | Optional separate loopback port for the native app API. Leave unset for a private deployment. Must differ from PORT. Ignored in readiness mode. |
| DRIFT_ACCOUNT_MIB | Defaults to 2048 per user, with at most 5,000 items. |
| DRIFT_FILE_MIB | Defaults to 512 per file. |
| DRIFT_RESERVE_MIB | Leave at least 512 MiB free by default. |

## Connecting the clients

Keep the dashboard and its entire listener private. The Windows and Android apps can use a different HTTPS address. Set `DRIFT_CLIENT_PORT` only on a server package supporting it. The second listener accepts only the health check and native session and mix requests. It cannot serve the dashboard, its assets, administrator login or account list. Each listener issues its own sessions. Both use the same accounts, media and SQLite database. Never run a second database writer for this feature.

For a small opt-in pilot without a purchased domain, Tailscale Serve can keep the dashboard private on 8443. After separate authorization, Tailscale Funnel can publish the client listener on 10000. Never publish the port pointing at the dashboard or Homedroid. Before publishing, verify locally that the client listener rejects the administrator routes and requires a user session for library access. Check access rules, disk quotas, backup and deletion processes. Verify the actual public hostname from a non-tailnet device with TLS checks enabled before bundling it. Funnel is bandwidth limited. Use a stable HTTPS origin controlled by the publisher for distribution. Avoid temporary tunnel addresses.

Use the public client origin in the apps only after it has been verified. Keep `DRIFT_ORIGIN` set to the private dashboard origin. The app discloses registration before **Continue with Discord**. The sign-in flow opens and closes a session on the existing client listener. Only a separately requested sync accesses the media endpoints.

The connected pilot builds include the verified client address on port 10000. Earlier portable builds have the remote service disabled. The original Discord callback stays at the device's loopback address. No additional Discord redirect or client secret is required. To change the client destination, close the development EXE, use PowerShell 7 from the private Drift project root and replace the example with your own verified origin.

```powershell
.\tools\configure-home.ps1 -Origin 'https://drift.example.org'
.\build.ps1
.\tools\test-android.ps1
```

The project now builds both clients for that destination, with no user-supplied URL. Keep origin control up to date. Run `.\tools\configure-home.ps1 -Disable` and rebuild to disable Home. For an actual user release, follow the release checks in PROJECT_STATUS.md. The Android QA package has a separate identity. No real release signer is in this ZIP.

## Identity, storage and operations

The app holds the Discord bearer in native process memory for a connected build. It sends that credential over HTTPS to the maintainer-selected host at successful sign-in, on registration retries and when the user requests a sync. The service uses Discord's current authorization endpoint to verify the app ID, identify scope, expiry and user. It does not save Discord tokens. Temporary session keys expire after at most one hour and clients request their removal when done. The dashboard never receives the user's Discord credential. Protect the server, its proxy and deployment settings accordingly.

SQLite stores account details, plan labels, filenames, titles, sizes, durations, artwork indices and checksums. Files live in the private media subdirectory. Stop the service before backing up the entire data directory including any SQLite journal files. Protect backups, test restore on a separate copy and keep original local mixes. Define retention and deletion procedures before inviting users. An admin deleting a file directly can break the index. There is no self-service deletion in this pilot.

Before real subscriptions, add a privacy notice, deletion workflow, per-user abuse protection, stronger administrator authentication, audited plan changes, secure payment verification and tested off-device recovery. Phone uptime, flash wear, thermal limits, home upload bandwidth and Android background restrictions matter. Do not rely on this pilot as the only copy of recordings or as a billing system.

[Homedroid runtime and deployment](https://github.com/sudiptacmd/homedroid#hosting-and-deploying-from-github) · [Discord authorization information](https://docs.discord.com/developers/topics/oauth2#get-current-authorization-information) · [Node SQLite](https://nodejs.org/api/sqlite.html)

