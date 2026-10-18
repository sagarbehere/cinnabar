# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-18, end of the thirty-sixth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 (views, drag and drop, properties) in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **Next.** Designed (ADR 137); the relay is live; no app code yet. |
| 5 — the iPhone, fully | Not started. |
| 6 — the Hermes agent | Not started (after the phone, by the owner's choice). |
| 7 — recurrence and notifications | Not started. |

**Done in the thirty-sixth session:**
- **The steering rebuilt (ADR 134):** `docs/lessons.md`, `docs/process.md`, `docs/backlog.md`, size budgets, the `Sweep:` block.
- **The relay is live at `wss://sync.cinnabar.app`** (ADR 135, `infra/relay/`): `cinnabar-relay.service` behind the locally managed Cloudflare tunnel `cinnabar`, admitting **no owner yet** (an unlisted owner gets 401). Runbook: `docs/process.md`, "The relay on the VPS".
- **Sync on a device designed (ADR 137, accepted):** the recovery phrase is the account and links devices (a QR code to add one); the owner id names it to a relay; the write key lets a device write; a subscription to the hosted relay attaches to the owner id (subscribing from the app; a sync code only for gifts, prepaid or moving). The relay is a setting on each device, with a status dot, pause, stop, and "delete my data from the relay" (the refusal after it keeps a hash of the write key, for 90 days).
- **Hostnames:** `cinnabar.app` the website; `app.cinnabar.app` the web app and PWA on Cloudflare Pages (its origin must never change); `sync.cinnabar.app` the relay. Cinnabar will be open source; paid hosted sync is possible later (B-13).

## Next: Phase 4, in this order

0. **Upgrade Evolu** (8.11 → the latest 8.x) in one unit: the app's `@evolu/common` and `@evolu/web`, the relay's `@evolu/nodejs` (`infra/relay/README.md`), and evoluhq/evolu#734's case, fixed upstream on 2026-10-12, which ADR 096's contract test then turns into the ordinary case; then restage and reinstall the relay. Cheapest before real data syncs.
1. **The data guards** (`docs/backlog.md`, before the first synced write): B-01 distinct property-id and key types; B-02 a `Changed<T>` patch type; B-03 the whole-value JSON column allowlist; B-04 tolerant readers per stored value; B-11 two-replica tests for the 14 uncovered operations.
2. **The relay setting and starting** (ADR 137 decisions 2–3): the relay in `LocalState`; [SYNC-19] and [UI-23] rewritten first (spec before code); *Start using Cinnabar* / *I already use Cinnabar*; the CSP allows `wss:` to any host (decision 9).
3. **Settings → Sync** (decisions 4–7): turning sync on (the allowlist path; the owner id shown), *Add a device* (the QR code), the status dot, pause and stop.
4. **The web app on Cloudflare Pages** at `app.cinnabar.app` ([SYNC-14]) with the PWA basics ([UI-39], [UI-40]), so the owner can test the Mac app against the browser.
5. **Turn sync on for the owner:** export a backup first; the owner's Mac keeps its own account; put its owner id in `CINNABAR_RELAY_OWNERS` on the VPS (`docs/process.md`).
6. **Deleting from the relay** (decisions 8, 10): the request in `infra/relay` and its button.
7. **Phase 4's exit:** conflict and reparent-race tests, the scripted chaos test on two replicas, 10+ minutes idle ([SYNC-12]); CI back on (`docs/phases.md`, Enforcement).

The owner's extended testing runs alongside: the Mac app against the browser once item 4 is done.

## Waiting on the owner

- A WAF rate-limit rule for `sync.cinnabar.app` (Cloudflare → `cinnabar.app` → Security → WAF), if not added yet.
- D10–D12 in `docs/reviews/2026-10-17-delegated-decisions.md`, to read.

## Also due

- **The periodic architecture review:** 7 days of active work after 2026-10-16, or Phase 4's exit, whichever is first (`docs/reviews/prompt.md`; it reads `docs/backlog.md` first).
- **Small backlog items** (B-10, B-14) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`) and runs the visual snapshots.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`. Its coverage map is its own; layout changes get their snapshot check on the Mac. Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **Others on the owner's relay** (family, friends): each their own account; add their owner ids to `CINNABAR_RELAY_OWNERS`.
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** read evoluhq/evolu#734 first (ADR 096); the relay's `@evolu/nodejs` moves with the app's `@evolu/common` (`infra/relay/README.md`).

## Things to watch in daily use

- An edit that takes a task out of the view keeps it there for 5 s ([UI-46]); completing is instant, Undo in the toast (ADR 036).
- Subtasks inherit a parent's due date and deadline, so on that day the open branch shows in Today.
- Removing a task's only date or tag sends it back to the Inbox if never processed; a drop on the Inbox clears them.
- A click in a multi-selection waits 0.3 s for a double-click ([UI-55]); a second click at a row that just left is ignored for 0.5 s ([CMD-33]).
