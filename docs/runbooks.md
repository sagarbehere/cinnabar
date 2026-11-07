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
- **Deploys:** only by the owner, from the Mac, after the unit's push: `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app` (it warns if the build speaks another Evolu protocol than the relay, ADR 153; Wrangler signed in with `npx wrangler@4.147.0 login`). A session prepares the step and gives it to the owner.
- **First looks:** the checks in `infra/web/README.md`; Pages' dashboard lists each deployment with its commit.
- **Keep the zone's RUM off** (*Speed* → *Real User Measurements*): it injected Cloudflare's analytics beacon into the page, which the policy refuses (2026-10-19). With a browser's headers, `curl -s -H 'Accept: text/html' -A Mozilla https://app.cinnabar.app/ | grep cloudflareinsights` finds nothing.

## Phase 6's deploy rule (ADR 200 decision 34)

When Phase 6's build reaches the owner's devices (after the week of use, ADR 199 decision 3): deploy the web app and build the Mac app, then open Cinnabar on the Mac, in the browser and on the iPhone, reloading each when it offers the new version; only then set a time or a repeat. Until every device runs it, an older one completes a recurring task as a plain one and writes dates alone (read as no time; the zones at ±10 hours and beyond can't be caught: `infra/web/README.md`).

## The chaos tests (ADR 156)

`npm run test:chaos`, by hand, on the Mac: the core chaos test long (twelve fixed seeds and one new one) and the browser chaos test (the built web app in WebKit and Chromium, cut off and reconnected at random while keys edit both; 3 minutes, `CHAOS_MINUTES` to change it). Run it at a phase exit, before and after an Evolu upgrade, and after a change to the sync code (`packages/storage/src/evolu/`, `apps/app/src/storage.ts`, `apps/app/src/state/sync.ts`, `tests/sync/relay*.ts`). A failing seed is a bug. The full run has the core test short (`npm run test:evolu`).
