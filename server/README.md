# Drift Home · Private deployment

This is a self-hosted pilot for one trusted server and a small number of users. Windows and Android keep their existing local libraries and direct LAN sync. Check phone readiness, private HTTPS and public routing after every restart. Payments and feature restrictions are disabled.

## Upgrading to Drift Home 2.9.0

The free Windows and Android clients use the existing authenticated workspace connection. An older server keeps its existing community controls. Home 2.9 adds SQLite tables on startup. Before an authorized upgrade, verify a backup and test a restore in a separate private directory. Use disposable data for `node --test server/home29.test.mjs` and `node tools/check-ui.cjs --community`. Keep the application listener and the private dashboard on separate routes.

When upgrading an existing installation with `--activate-homedroid`, the build restores the latest snapshot into a new private temporary directory and checks the database and recordings before activation. It removes that copy after the check. A missing or invalid backup or insufficient disk space stops the upgrade. A clean installation without a database or backup directory skips this check.

### Community

- **For you** prioritizes followed creators, other creators whose work you like or save as a favorite, and similar post types. Recent likes and publication time help order the results. Search stays available. Personalization uses explicit reactions and approved content. Mix links and private listening history stay out of discovery.
- **Saved** holds up to 30 private collections and playlists per account, with 100 references each. Save profiles, presets and visuals from discovery. For a playlist, paste an approved unlisted mix link from the same Home server or choose **Add to private playlist** in Mix feedback. Reorder, rename and remove items without changing the original posts. Unpublishing removes references. Blocking clears saved links between those accounts. Pausing publication hides them until approval.
- **Play in order** loads one mix at a time over the signed-in connection and automatically advances. Each 192 KiB part requires current access. A downloaded mix can finish playing after removal. Playback uses temporary memory and requires an open player. Allow time and network data for each file to load. In-app playback is limited to 32 MiB per mix on Android and 64 MiB on Windows. Use the original link for larger mixes. Keep the client’s network preferences in mind.
- **Inbox** shows up to 60 recent updates within 30 days. New work by followed creators, submission decisions, shared project comments, mix feedback and creator replies can generate updates. Open Community or let account sync refresh the unread count. Marking updates read applies to the account. Private messages stay in the original conversation.
- **Challenges** accept one approved preset or visual per creator. Under **Health, activity & community → Community challenges**, an administrator can open up to five at a time, running for 7, 14 or 30 days. Creators can replace or withdraw their own entries. Closing a challenge leaves the original posts available. The server clears expired challenge records after 30 days.
- The separate Discord invitation remains disabled until the owner supplies an official public invite in the existing `discord-invite` meta tag and rebuilds both clients. Discord sign-in is independent.

### Private dashboard

**Live performance** shows up to five minutes of five-second samples. CPU measures process time relative to one core. Memory is resident process memory. Request counts cover the client listener. Response times include transfers. The 95th percentile uses up to the first 2,048 completed or interrupted requests in each interval. History clears on restart. The graph refreshes with the operations panel visible.

**Storage forecast** uses the trend in actual free disk bytes across up to 30 daily UTC samples, including changes from other applications on the device. Estimates begin after four samples spanning at least three days. The projection estimates days until the configured reserve at that growth rate. It does not change quotas. Backups, deletions and temporary files can move the estimate.

**Automatic restore tests** run with each backup. After the existing checks pass, the service tries a full restore into a new private directory inside backup staging. It opens the restored SQLite database, checks foreign keys and integrity, then rereads every restored recording and compares its size and SHA-256 against the restored index. It removes the temporary copy afterwards. A deferred test means the space estimate would cross the reserve. The verified snapshot remains available for manual testing. Free space for a full copy before the next run. Failed tests preserve previous snapshots and trigger backup retries. Review the latest 30 results privately. A local restore test cannot protect against loss of the phone.

**Community review** filters the latest 100 prioritized submissions by title, type, ID, report status or challenge. Use **Pause publication** to hide an approved post temporarily while keeping its reports open. Pausing a profile hides the creator’s approved content as well. Approval restores visibility and clears reports. Takedown removes the post. Confirm each operation with the administrator key.

### Alerts when the dashboard is closed

Delivery is off by default. If you already operate a trusted HTTPS webhook, set `DRIFT_ALERT_URL` only in the private service environment and restart the service during an authorized maintenance window. Leave it unset to disable delivery. Keep the complete URL private. The dashboard reports configuration and delivery times without displaying the URL. Existing browser alerts work independently while the dashboard is open.

The running server sends a JSON POST on an outage or warning and on recovery. The payload includes only `service` (Drift Home), `name` (site, sync, dashboard, storage, backup or recovery), `state` (unreachable, low, reserved, failed, overdue, deferred or ok) and `at` (Unix milliseconds). Return a successful HTTP status within seven seconds. Redirects are disabled. A failed delivery is retried after five minutes if the problem persists. Route alerts require configured probes. The server checks local storage and backup state every minute. An offline or powered-down phone cannot send alerts. No endpoint or third-party account is provisioned by Drift.

## Upgrading to Drift Home 2.8.0

Use an isolated data directory and the packaged Home service for staging. Run `node --test server/test.mjs server/sync28.test.mjs server/community28.test.mjs` from the project root. Before a live upgrade, verify a backup and restore it into a separate directory. Keep the previous service and its data snapshot together. Startup adds tables and upgrades pending project uploads. Existing 2.7 clients can continue connecting. Keep the dashboard on private HTTPS and expose only the client listener and website publicly. There are no paid gates.

- Uploads from different devices can progress independently. A competing edit can require a separate local copy. Reopen the project and compare revisions before sharing it again. Test a connection change and concurrent edits on two devices before broad rollout.
- The dashboard counts distinct device IDs seen in the last five minutes, day and 30 days by platform. Daily, weekly and monthly account activity uses UTC and a rolling 90 days of samples. Storage charts reflect each account's sampled size. Do not use partial periods as full-period totals.
- The dashboard shows the latest 100 administrator events from up to 1,000 kept for 30 days, the last 30 backup results and recent service transitions. Browser alerts are opt-in and need a signed-in dashboard running with notification permission. Check the dashboard again after reconnecting. Run a separate restore drill to confirm recoverability.
- Review community and feedback reports on the private dashboard. Blocking removes mutual interactions and shared editing access. Unblocking does not recreate them. Public links can still be viewed while signed out. Trending uses new likes over seven days. Creator discovery lists published profiles. Leave the Discord invite disabled until the maintainer provides one.

## Upgrading to Drift Home 2.7.0

Use the tested Home ZIP and its matching website package. Keep the database, media, backup keys and previous archives separate. Check a recent verified backup before upgrading. Existing 2.6 clients keep their original copy protocol. No hosting, payment or role change is required.

### Service availability

The signed-in dashboard shows time since this process started, HTTPS probe results, the last failure for each route, free space and backup warnings. Counts restart with the process. A backup that failed, has not appeared after 30 minutes or is older than 25 hours needs attention. Storage warnings start below twice the configured reserve. The existing low-space safeguards still apply.

On the separate-client production configuration for a Tailscale hostname with the private origin on 8443, the phone makes unauthenticated HTTPS GET requests to the website on 443, client health on 10000 and private health on 8443. Each checks a service marker, without credentials, redirects or administrative account requests. Checks start after five seconds and repeat every five minutes, every minute during a failure. Only state changes are logged. Set DRIFT_ROUTE_CHECKS to off to disable these checks. Other deployments show checks as unconfigured.

The probes show what the phone itself can reach. Some phones cannot resolve their private hostname. An unreachable private check can coexist with a working dashboard on another tailnet device. Independently check the public site and client API from outside the tailnet. The probes do not edit Tailscale settings. If all routes disappear, use Homedroid logs and check Serve status on the phone. Keep the private dashboard and the Homedroid console out of Funnel.

### Library and community

The client listing now advertises transfer support. Interrupted uploads keep owner-specific fragments for up to 24 hours, cleaned on restart or the next applicable listing. Fragments are excluded from backup and sharing. Successful transfers validate the complete digest and size. Identical content may share storage within one account, with independent metadata and quota accounting. Dashboard media totals represent logical file sizes. Actual free disk space includes temporary uploads and backup use.

Review reports and enter a clear moderation reason for the creator. The dashboard displays the latest 100 decisions across accounts. Each creator can see their own recent submission events, including removal reasons. Treat moderator notes as visible to the submitter. Private project comments are tied to current sharing access. A listener can only read their own mix feedback and creator replies. Check access, moderation and account deletions again after any restore.

## Drift 2.6.0

Run `node --test server/test.mjs` and `node tools/check-ui.cjs --community` on an isolated machine with the development dependencies. Package with `./tools/package-home.ps1`. Use the package with its fonts and `features.mjs`. Preserve the previous bundle and a verified recovery snapshot. Test a restore into an empty directory before an approved upgrade. The service adds SQLite tables on first start. Old clients keep their existing library protocol.

Keep the private administrator listener on the private HTTPS route. The client listener also serves anonymous GET requests for `/v1/notice`, `/v1/community`, and approved `/share/<opaque-id>` pages, with media or preset downloads only for that post. Anonymous report forms POST to the post page. Only the public catalog permits cross-origin reads. Keep admin and management routes off the public listener. The web bundle uses the same public HTTPS origin in web/site.js and web/server.mjs. Update both when relocating.

**Health, activity & community** shows distinct active accounts for the last 24 hours, UTC days and the last 30 calendar days. Platform and version groups count unique accounts in each group, so totals may overlap. The first graph points start at upgrade. CPU uses process time relative to one core, RAM shows process RSS and system availability. Failed sync counts cover authenticated requests reaching the service. Offline clients cannot report failed connections here. Media and project storage excludes the SQLite overhead and backups. The warning uses the configured reserve and recent growth. Backup history lists retained successful snapshots.

Re-enter the admin key for each operation. Maintenance pauses client actions, discovery and shared media while keeping announcements, health and the private dashboard available. An announcement is public. Clear it by saving empty text. Never put a secret or personal information in a notice.

### Community operations

Review every submission before publication, including the separate public profile. Review media on the private dashboard only. The browser retrieves the whole file for review, so check available memory. Submitted mixes reuse the owner's quota and existing immutable file. Approving a profile makes its approved posts available. Mix links are unlisted. A report flags the entry for review. Take down unauthorized material promptly, including copyright complaints. Taking down a creator removes their published entries and links. Suspending an account hides its posts. Do not distribute the service broadly without capacity planning, a moderation contact and a response process. Re-check takedowns before making restored data accessible.

Optional TOTP uses 30-second periods and single-use codes. A successful check authorizes sensitive actions for two minutes on that session. The encrypted backup includes authenticator data, device blocks and pending submissions. Keep live storage private and never copy a production database into tests. A revoked installation can sign in again interactively. Device sign-out is not a Discord token revocation. Do not rely on legacy clients to honor newer security prompts.

## Drift 2.4.0

Read [Premium Management](PREMIUM.md) before upgrading. The dashboard adds calendar terms, one-time 12-character keys, account history and selective revocation. Payments and paid restrictions are disabled. The server also supports new effect parameters, reverse, normalization and visual layouts. Upgrade the server before clients. Test on a disposable directory, confirm recovery and retain the previous bundle.

## Drift 2.3.0 compatibility

Upgrade the server before syncing the new EQ, color controls and non-destructive edit decisions. Clients keep source audio and custom visuals locally. Existing library and project formats remain readable. Run the backup and recovery checks with isolated data before deploying. Keep the previous server package and a current backup available.

Existing fixed-term and indefinite grants migrate automatically. Legacy 2.3 codes keep their original 30-day redemption window. Disable unused legacy codes through Premium Management → Legacy codes.

## What it does

- Connected builds verify Discord sign-in and update one record per Discord ID. The first connection date and existing plan are preserved.
- After accepting the terms, clients automatically copy completed library MP3s and MP4s on sign-in, launch, save, foreground and reconnect. An open library checks every 12 seconds. Idle foreground checks run every 45 seconds. Failed connection attempts retry after 3, 8, 20 and then 45 seconds. Leave Drift open until the library reports completion. The released 2.1.1 clients still need manual transfers.
- Files are streamed and checked against the byte count and SHA-256 before registration. The server checks the stored file length before committing its size to SQLite. An authenticated private storage watch wakes the dashboard on commit. A 30-second refresh also checks account changes. Free space includes storage used by other applications. Available upload space excludes the configured reserve.
- Missing recordings are copied in both directions. 2.2 clients also share library collections, profiles, new presets and project settings. A deletion marker prevents old clients from republishing a deleted file. Direct pairing transfers recordings separately. Original tracks and custom backgrounds stay on the device.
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

Use the public client origin in the apps only after it has been verified. Keep `DRIFT_ORIGIN` set to the private dashboard origin. The app discloses registration before **Continue with Discord**. The client reuses a verified session for automatic library transfers. Only the admin listener accepts authenticated storage watches.

The connected pilot builds include the verified client address on port 10000. Earlier portable builds have the remote service disabled. The original Discord callback stays at the device's loopback address. No additional Discord redirect or client secret is required. To change the client destination, close the development EXE, use PowerShell 7 from the private Drift project root and replace the example with your own verified origin.

```powershell
.\tools\configure-home.ps1 -Origin 'https://drift.example.org'
.\build.ps1
.\tools\test-android.ps1
```

The project now builds both clients for that destination, with no user-supplied URL. Keep origin control up to date. Run `.\tools\configure-home.ps1 -Disable` and rebuild to disable Home. For an actual user release, follow the release checks in PROJECT_STATUS.md. The Android QA package has a separate identity. No real release signer is in this ZIP.

## Identity, storage and operations

The native apps protect remembered sessions with Windows DPAPI or Android Keystore. They send the access token over HTTPS to the configured server to open a session. OAuth refresh tokens are used only with Discord. The service uses Discord's current authorization endpoint to verify the app ID, identify scope, expiry and user. It does not save Discord tokens. Temporary session keys expire after at most one hour and clients request their removal at sign-out. The dashboard never receives the user's Discord credential. Protect the server, its proxy and deployment settings accordingly.

SQLite stores account details, device activity, library documents, per-user limits, media metadata and checksums. Files live in the private media subdirectory. Keep this data directory outside every web root. The persistent directory must be exclusive to a single server process.

### Management, deletion and retention

Use **Manage** in the private dashboard to inspect device history, change the account upload limit in MiB, suspend or reinstate access, remove a mix or erase an account. These actions require a fresh entry of the admin key. Suspension revokes server sessions. Lowering a limit preserves existing media. Never delete media directly on disk.

Recent installation IDs, platform and activity are limited to 20 per user and cleaned after 90 days. Administrative events use shortened pseudonymous subjects, with daily cleanup after 30 days or 1,000 events. Clients can erase live account data under **Profile & devices**. This removes server recordings and metadata, revokes sessions and retains a salted subject marker to prevent silent re-enrollment. Per-mix removal markers retain filenames and checksums until account deletion. Exports, other local data and prior snapshots can remain. Verify ownership privately for support requests. Never collect Discord credentials.

### Automatic backups on Homedroid

The production process checks on startup and every 30 minutes. It creates a snapshot when none exists or 24 hours have passed. It retries failed runs and keeps the seven latest verified snapshots. The dashboard reports the latest verification time. SQLite is copied consistently. Media objects are shared across snapshots by content hash. Restores authenticate the encrypted files, run SQLite integrity checks and verify media sizes and SHA-256. Storage reserve checks can defer backups. Check disk space and investigate any backup warning before relying on recovery.

Keep the entire `backups-v1` folder, including its hidden key, private. Backups remain on the same phone. They cannot protect against loss of that phone, a compromised server or failure of its storage. There is no network endpoint to download or restore backups.

To recover, stop the app service, preserve the original directory, then run locally from the deployed server folder with a new, unused absolute destination. Supply an optional timestamp filename for an older snapshot.

```sh
node recovery.mjs restore /absolute/data /absolute/new-directory
```

The command never replaces the live database. Review deletions, suspensions and consent changes since the snapshot before allowing access. Reapply later restrictions privately. Keep the original data and backup folder intact. Test the recovered copy on an isolated listener before changing the persistent directory, updating any matching deployment configuration and restarting. Verify the private dashboard and public client-only listener separately.

Before wider distribution, review the privacy notice and retention policy, add independent secondary authentication and test recovery under phone storage pressure. Phone uptime, flash wear, thermal limits, home upload bandwidth and Android background restrictions matter. Do not rely on this pilot as the only copy of recordings or as a billing system.

[Homedroid runtime and deployment](https://github.com/sudiptacmd/homedroid#hosting-and-deploying-from-github) · [Discord authorization information](https://docs.discord.com/developers/topics/oauth2#get-current-authorization-information) · [Node SQLite](https://nodejs.org/api/sqlite.html)

