# Runbooks

How to run, deploy and debug what lives outside the repo's tests, for this deployment. Reference, not part of the reading set: `docs/process.md` says when to open it. `docs:check` checks the paths it names.

## The relay on the VPS (this deployment)

How to run, update and debug the sync relay that serves the owner's devices (ADR 135). The generic how-to and checks are `infra/relay/README.md`.
- **Access:** `ssh sagar@100.80.38.113` (the tailnet; key login). `sudo` asks for the owner's password, so a session can't run it: it prepares the step and the owner runs `ssh -t sagar@100.80.38.113 'sudo …'`. `sagar` reads the services' logs without `sudo` (it is in `systemd-journal`).
- **What runs:** `cinnabar-relay.service` (user `cinnabar-relay`, `127.0.0.1:4000`, data `/var/lib/cinnabar-relay`, settings `/etc/cinnabar-relay/env`) and `cinnabar-tunnel.service` (user `cinnabar-tunnel`, the locally managed tunnel `cinnabar`, id in `/etc/cinnabar-tunnel/id`, config `/etc/cinnabar-tunnel/config.yml`, credentials root-only). Public address `wss://sync.cinnabar.app`; the domain `cinnabar.app` is on Cloudflare's free plan, in the account that also holds `hermes`'s own tunnel `hermes-webui`. The staged copy is `~sagar/cinnabar-relay`.
- **First looks:** `systemctl status cinnabar-relay cinnabar-tunnel`; `journalctl -u cinnabar-relay -u cinnabar-tunnel -n 50`; from the Mac, a WebSocket to `wss://sync.cinnabar.app?ownerId=x` should get 400 and an unlisted owner 401 (`infra/relay/README.md`, Checks).
- **Known faults:** a client refused with 401: its owner id isn't in `CINNABAR_RELAY_OWNERS` (then `sudo systemctl restart cinnabar-relay`). The relay stopped after five failed starts: a setting doesn't read, the log names it. 1033 or 530 from Cloudflare: the tunnel isn't connected (`cinnabar-tunnel`'s log; `cloudflared tunnel list` needs a fresh `cloudflared tunnel login` as `sagar`, whose certificate is removed afterwards). `install.sh` refusing the staging: something there is group-writable or not `sagar`'s (rerun `stage.sh`). A client that connects but never syncs: the app's and the relay's `@evolu/common` differ (the test in `tests/integration/relay-settings.test.ts`).
- **Update:** from the Mac, `npm run deploy:relay -- sagar@100.80.38.113 --relay wss://sync.cinnabar.app` (B-105: the README's three steps, `install.sh`'s sudo asking the owner's password once, then the checks); the tunnel's script is `tunnel.sh`.

## The web app on Cloudflare Pages (this deployment)

How the owner's web app is served (ADR 147); the generic how-to is `infra/web/README.md`.
- **Where:** the Pages project `cinnabar`, in the Cloudflare account that holds the `cinnabar.app` zone (and the relay's tunnel); custom domain `app.cinnabar.app`. Its origin never changes ([SYNC-14]).
- **Deploys:** only by the owner, from the Mac, after the unit's push: `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app` (it warns if the build speaks another Evolu protocol than the relay, ADR 153, and refuses a commit with no passing full run unless given `--without-full-run "<reason>"`, ADR 205; Wrangler signed in with `npx wrangler@4.147.0 login`). A session prepares the step and gives it to the owner.
- **First looks:** the checks in `infra/web/README.md`; Pages' dashboard lists each deployment with its commit.
- **Keep the zone's RUM off** (*Speed* → *Real User Measurements*): it injected Cloudflare's analytics beacon into the page, which the policy refuses (2026-10-19). With a browser's headers, `curl -s -H 'Accept: text/html' -A Mozilla https://app.cinnabar.app/ | grep cloudflareinsights` finds nothing.

## Deploying a Phase 6 unit (ADR 202, ADR 200 decision 34)

At the end of each unit, once its reviews are recorded and a full run passed on its last commit (units 6 and 7a also after a day on a throwaway account and the chaos test):
1. **Export first:** on any device, Settings → Data → *Export*; keep the file.
2. **The web app:** `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app` from the Mac (the owner); it refuses a commit with no passing full run (ADR 205), so the Mac app below, built from the same commit, is covered too.
3. **The Mac app:** quit Cinnabar; the session builds Cinnabar.app (in the Tauri build's `target/debug/bundle/macos` folder under `apps/app/src-tauri`, which exists only after a build) at the deployed commit (*Machines* below, signed `Cinnabar Local Signing`); open that build (or copy it over the one in Applications).
4. **The iPhone and every browser tab:** open Cinnabar; reload when it says a new version is ready (Settings shows the build).
5. **Then** use what the unit brings. Until every device runs it, an older one completes a recurring task as a plain one and writes dates alone (read as no time; zones at ±10 hours and beyond can't be caught: `infra/web/README.md`), and (from unit 2, ADR 201) reads a view whose chips a newer device saved with dates in them as needing repair and refuses to save it; (from unit 4, [PROP-27]) its repair of old types' values sets a date property's value with a time aside in `orphaned`, so give a date property no time until every device runs unit 4.
6. **The log:** the deploy log below gets the date and commit; `docs/progress.md`'s *Deployed* line, the last one only.

## The chaos tests (ADR 156)

`npm run test:chaos`, by hand, on the Mac: the core chaos tests long (twelve fixed seeds and one new one each: random edits of every kind, and recurring tasks completed, skipped and edited offline, `tests/chaos/recurring.test.ts`, each series ending as one live task with one copy per occurrence completed) and the browser chaos test (the built web app in WebKit and Chromium, cut off and reconnected at random while keys edit both; 3 minutes, `CHAOS_MINUTES` to change it). Run it at a phase exit, before and after an Evolu upgrade, and after a change to the sync code (`packages/storage/src/evolu/`, `apps/app/src/storage.ts`, `apps/app/src/state/sync.ts`, `tests/sync/relay*.ts`). A failing seed is a bug. The full run has the core test short (`npm run test:evolu`).

## Deploy log (ADR 202; moved from `docs/progress.md`, ADR 134 decision 10)

- 2026-11-08 to 2026-11-13: units 1–9 and the smoke test's fixes (`git log` of this file).
- 2026-11-14: everything after d492091 (ADR 206's panel, the date headings, P2 in Settings, Select and a row's long-press menu, the iPad's text selection, the entry row, Evolu 8.27.2 / web 3.7.1), by the owner from 2daa98d, web and Mac app (`--without-full-run`: 2a6d4a8's run failed on two things only, 2daa98d's own tests proved their fixes; its full run then passed); the relay redeployed on Evolu 8.27.2 just before.
- 2026-11-15: everything after 2daa98d (the scoped review of 2026-11-14's fixes: core's day text, the near-day words, the field panel's words and marker, the queue's `oneWaiting`, the notifier's `startRun` and its retry; [UI-85] and [UI-108] reworded), by the owner from e3a4820, web and Mac app; the full run of 112d390 passed (the commits after it change docs only). The relay unchanged. B-143 still waits for a Mac build.

## Machines and standing decisions (moved from `docs/progress.md`, ADR 134 decision 10)

- **Start:** `git pull`, then `CLAUDE.md`'s reading set; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The iOS app** (ADR 207, from unit 1): on the Mac, beside Xcode, the Rust targets `aarch64-apple-ios` and `aarch64-apple-ios-sim` (`rustup target add`) and, from Homebrew, `xcodegen`, `cocoapods` and `libimobiledevice` (`tauri ios init` installs the last itself; on 2026-11-15 that pulled in openssl@4 and unlinked openssl@3, relinked by hand: `brew unlink openssl@4 && brew link openssl@3`). The Xcode project, `apps/app/src-tauri/gen/apple`, is committed (rerun `tauri ios init` after changing the bundle id, the version or the oldest iOS: a test compares them); its `assets/`, `Externals/` and `build/` are made by each build, so a fresh clone builds as is; the iOS icons come from `npm run icons`; Info.plist keys of ours go in `src-tauri/Info.ios.plist`. The Simulator, unsigned: `cd apps/app && PATH="$HOME/.cargo/bin:$PATH" npx tauri ios build --debug --target aarch64-sim`, then `xcrun simctl install <device> src-tauri/gen/apple/build/arm64-sim/Cinnabar.app` and `xcrun simctl launch <device> com.codemastery.cinnabar`. A device needs the team id in `APPLE_DEVELOPMENT_TEAM` (Tauri's own variable, read over the config's `bundle.iOS.developmentTeam`; never written in a file, ADR 207 decision 6).
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; Xcode 27.2 installed and active (the owner, 2026-11-13, ahead of Phase 7; its ADR records it), no Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app with an App Store exception (ADR 197), MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
