---
areas: [SYNC]
phase: 4
---

# Sync, security and deployment

Sync uses Evolu (ADR 004). All Phase 0 spike gates passed (ADR 014), so the fallback below is not used. Data is always stored through the Evolu adapter, so a device that starts syncing needs no migration.

## Storage adapter

`packages/storage` exposes a `StorageAdapter` interface: `query(kysely) → live result`, `mutate(ops[])` (one transaction), `subscribe`, `owner/mnemonic`, `export/import`.

- **[SYNC-01]** `core` depends only on the `StorageAdapter` interface, never on Evolu directly. Enforced by dependency rules. (phase 1)
- **[SYNC-02]** `mutate(ops[])` applies all ops in one transaction: either all persist or none do. An op storage can't hold (a column the schema doesn't have, a value it can't store, or a change too big to sync: over 640,000 bytes as sync encodes it) refuses the whole mutation before anything is written. (phase 1)
- **[SYNC-03]** The storage layer tells the app whenever data changes, whether the change is local or arrives by sync, and whatever time it was made (a change made earlier on another device, offline or with a clock behind, counts too). The app then refreshes what it shows once, never once per change in a batch (ADR 057). (phase 1)
- **[SYNC-04]** With no relay set ([SYNC-19]), or sync paused ([UI-78]), the app stores all data locally through the same adapter and makes no network connections for its data: no sync connection, and nothing of the account is sent anywhere. The web build still loads its own files from its origin and looks there for a new version ([UI-39], [UI-81]). (phase 2)

- **[SYNC-15]** The Evolu adapter always passes `transports` explicitly: it opens with `[]`, and syncs through this device's relay ([SYNC-19]) once it is read, or not at all when none is set. It never falls back to Evolu's default public relay. Each relay's address carries this account's owner id (`?ownerId=`), which the relay admits or refuses by ([SYNC-20], ADR 137). (phase 2)
- **[SYNC-16]** The main thread calls Evolu's `installPolyfills()` before any other Evolu code runs, in the app and in the agent. (phase 2)
- **[SYNC-17]** In a native app (Tauri's shell, on the Mac and on iOS), Evolu runs with its one-tab SharedWorker fallback (SharedWorker is removed before Evolu loads), because Evolu's SharedWorker does not start in WKWebView under `tauri://` (ADR 014). That fallback serves one set of Evolu's dependencies, so a window makes them once and opens every database through them: its account, an account being joined ([UI-23]) and the new one an erase makes ([CMD-53]). (phase 2)
- **[SYNC-18]** A built native app runs under a strict Content-Security-Policy: it loads scripts, styles, fonts, images and workers only from itself, runs WebAssembly but no other generated code, and connects only to Tauri's own IPC and to a relay ([SYNC-19]: any host over `wss:`, or this machine over `ws:`). Nothing may frame it, and it submits no forms (ADR 093). (phase 3)
- **[SYNC-19]** The relay is a setting on each device, kept in its local state ([DATA-13]) and never synced (the local state is the account's: a device that joins another account sets the relay in it once it is open): a new device needs it before anything syncs (ADR 137 decision 2). With none set, the device is local-only and opens no connection. It is a `wss://` address, or `ws://` to this machine (`localhost`, `127.0.0.1`), with a host and no query, fragment, `=`, user or password (the app adds the owner id as the query, [SYNC-15]), and a host name, port and path the sync engine takes (each part of the host 1 to 63 characters, 253 in all, letters, digits and `-._~!$&'()*+,;` only; not port 0; a path of those, `/`, `:` and `@`, and `%` only before two hex digits: B-100's review); setting one that isn't is refused with the reason, and a stored one that isn't reads as none. No build names a default relay yet: the address is always typed or pasted (ADR 137 decision 12; a default, offered when sync is turned on and never used unasked, waits for a hosted relay, B-38). The Content-Security-Policy's `connect-src` allows `wss:` to any host (ADR 137 decision 9). (phase 4)
- **[SYNC-21]** The account's recovery phrase is kept on the device, never synced and never sent: in the Mac app in the macOS Keychain and in the iPhone's and iPad's app in the iOS Keychain (ADR 207 decision 3: this app's own, never synchronised to iCloud's Keychain, though an encrypted backup of the device carries it to a device restored from it; readable once the device has been unlocked after a restart, so iOS waking the app while the device is locked can open the account, an item kept readable only while unlocked by an earlier version rewritten so when the app next reads it; ADR 208, Q135), one item per origin (each origin has its own database), in a browser in the origin's storage, which holds the database too (ADR 140). A keychain keeps the item after the app is deleted (iOS, and the Mac's too): a native app that finds a phrase there but no storage of its own (the app deleted and installed again, or its data cleared) forgets that phrase and starts as a first launch does, on a new account ([UI-23]); the old one is joined again like any device (ADR 209). With the shell's own mark beside the phrase, a file in the app's data folder outside the web view's storage, it was the storage that was cleared, not the app reinstalled: [UI-111] asks (ADR 211). Its own storage is told by a mark it keeps beside the database whenever it keeps a phrase, or, for an install from before the mark, by its database's files. A native app that finds a phrase where earlier versions kept it moves it to the Keychain, and removes the old copy only once the Keychain returns it; one there that differs from the Keychain's stops the launch with an error rather than opening either. (phase 4)
- **[SYNC-24]** A connection that died without closing is noticed by the sync engine (ADR 189, replacing ADR 185's sync check, ADR 194): the relay sends a frame when a connection opens and after each ping, at most every 30 seconds, and the engine replaces a connection after a sleep of 5 seconds or more, after 2 to 2.5 minutes without a frame, or after a request it sent goes unanswered. The engine checks each connection every 5 seconds, so after a sleep a dead connection is replaced within about 5 seconds of waking. The app asks for no sync round of its own, not even when it is shown again: *Synced*'s time is when this device last became up to date ([UI-76]), which a quiet connection keeps true, so nothing needs a fresh answer. While a request waits for its answer the status reads *Syncing*, never *Synced* ([UI-76]). (phase 5)

## Merging

- **[SYNC-05]** Concurrent edits to two different custom properties of the same task on two replicas both survive after sync ([DATA-20], [DATA-21]).
- **[SYNC-06]** Two replicas with concurrent edits, offline periods and reparent races converge to the same state. Covered by tests on two or more Evolu replicas syncing through a relay in the test process (`tests/sync/`, ADR 049), where the relay can hold every message so edits are concurrent, and a scripted chaos test.
- **[SYNC-07]** A property key rename on one replica, concurrent with value edits on another, converges without losing values.

## Encryption and keys

Encryption, key derivation and the mnemonic are Evolu's.

- **[SYNC-08]** The relay only ever receives ciphertext. (manual: inspect relay storage and traffic for plaintext task data)
- **[SYNC-09]** The agent never logs decrypted task data. Its audit log records tool names, arguments and resulting ids only. (manual: review agent log output after an end-to-end run) (phase 8)

## Relay

- **[SYNC-10]** The relay is self-hosted on a server the person runs as the systemd service `cinnabar-relay`, under its own system user, sandboxed, and reachable only from that server itself (the tunnel connects over localhost) (ADR 135). (manual: `infra/relay/README.md`'s checks: `systemctl status cinnabar-relay`, a connection to port 4000 from another machine refused)
- **[SYNC-20]** The relay admits only the owners listed in its settings, none when none are listed, and at most a set number of bytes per owner; a setting that doesn't read stops it with its reason (ADR 135). It refuses an upgrade without an owner id with 400 and an owner not listed with 401, each a complete response (`Connection: close`, `Content-Length: 0`) ended gracefully, so a proxy in front of it (the tunnel) passes the refusal on as sent and a client can tell "refused" from "relay down" (B-15).
- **[SYNC-23]** The relay answers `GET` and `HEAD` `/version` with the Evolu protocol version it speaks and the `@evolu/common` it runs, as JSON, never cached; `npm run deploy:web -- --relay <address>` reads it before building and warns when the build speaks another protocol, notes when only the Evolu version differs, and says when it couldn't check (ADR 153).
- **[SYNC-25]** A relay is updated from a checkout by one command, `npm run deploy:relay -- <user>@<server> [--relay wss://<public address>] [--port <n>]` (B-105), which names no server of its own: it refuses a tree that isn't committed and pushed on `main`, as the web app's deploy does ([SYNC-14]); copies `infra/relay` to the server, stages it as that user and installs it as root (`infra/relay/README.md`'s three steps, one password asked), showing the relay's last log lines; then waits for the server's own `/health` and reads its `/version`; with `--relay`, it reads the public `/version` and fails unless the relay runs the `@evolu/common` `infra/relay` pins and speaks the app's protocol. (phase 5)
- **[SYNC-11]** The relay is reachable at `sync.<domain>` through its own locally managed Cloudflare tunnel, `cinnabar`, run as its own sandboxed user with root-only credentials, and a WAF rate limit; a hostname that Cloudflare Access covers gets a **Bypass** policy, and everything else on the VPS stays behind Access (ADR 011, ADR 135). (manual: a WebSocket to `wss://sync.<domain>?ownerId=<an unlisted owner>` is answered 401; the rate limit is in the Cloudflare dashboard)
- **[SYNC-12]** The client keeps the WebSocket alive or reconnects, so sync survives Cloudflare dropping idle connections (~100s). Verified with 10+ minutes idle. (manual: leave the app idle ≥10 minutes, then edit on another device and confirm it syncs)

## Web app host

- **[SYNC-14]** The web build (the app in a browser and the iPhone's PWA) is served by Cloudflare Pages at its own hostname, `app.<domain>`, over HTTPS, with nothing but the static build; its origin never changes, since each device's data and keys live under it (ADR 016, ADR 136). A deploy uploads the build of a commit on `main` that is committed and pushed, never a working copy or another branch (`npm run deploy:web`, ADR 147), and only one whose full run passed on this machine (on it, or on the last commit before it that changed more than docs), unless the owner overrides that with a reason (`--without-full-run "<reason>"`), which the deployment's message records (ADR 202, ADR 205). (manual: the hostname serves the current build over HTTPS and nothing else)
- **[SYNC-22]** The web build is served with the native apps' Content-Security-Policy ([SYNC-18]) less Tauri's IPC, so it connects only to itself and to a relay ([SYNC-19]). Its headers also forbid guessing a file's type, send no referrer, keep its window apart from windows it opens, allow the camera to the app's own page only (Join's scanner, ADR 171) and turn off the microphone and location, and keep the browser on HTTPS for a year, without binding the domain's other hostnames. Its files named by their content may be cached for good; the page, the manifest and the service worker are checked again on every load (ADR 147). The end-to-end tests run under the same policy (on the development server, with the inline styles it injects allowed too), and a violation of it fails the test. (phase 4)

## Agent replica

- **[SYNC-13]** The agent service runs a headless replica (Node LTS, native SQLite) using the account's mnemonic, read from a file readable only by the dedicated system user `cinnabar-agent` (ADR 027). Its local SQLite database is not encrypted at rest, so its data directory is mode 0700 and owned by `cinnabar-agent` (ADR 014). Its device label is `hermes`. (manual: check file ownership and permissions on the VPS) (phase 8)

## Fallback sync (only if Evolu fails a gate)

- Per-field last-writer-wins op-log with hybrid logical clocks.
- Ops are encrypted client-side with libsodium (XChaCha20-Poly1305); the key is derived from the mnemonic with Argon2id.
- The relay is a dumb append-only blob store (`POST /ops`, `GET /ops?since=`) with a per-account token.
- Same `StorageAdapter` interface. About 1k lines plus tests.

If the fallback is adopted, ADR 014 records it and this section gains IDs.
