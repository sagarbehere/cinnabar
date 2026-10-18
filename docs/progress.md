# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-18, end of the thirty-ninth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **In progress:** the data guards, the relay setting, the sync dialog and B-15 are done. Designed (ADR 137, 139–142); the relay is live. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the thirty-ninth session** (all pushed; details in `git log`):
- **ADR 140, [SYNC-21]:** the Mac app keeps the recovery phrase in the macOS Keychain, one item per origin (`apps/app/src/account-key.ts`, `src-tauri/src/lib.rs`, `keyring`); it moves out of `localStorage` on first launch; a differing copy stops the launch. A browser keeps `localStorage`. Signature `phrase-store`.
- **The sync dialog** ([UI-23] rewritten, ADR 139, layout A): ⌘K *Set up sync…* or Settings → Sync; *Sync this account* (relay, then the phrase, Copy, the warning) or *Join* (phrase and relay; *Export first* ⌘E; it carries this device's name and theme, `DEVICE_STATE_KEYS`, and reloads onto the joined account). `packages/core/src/account.ts`, `apps/app/src/state/sync.ts`, `SyncDialog.vue`, `JoinHint.vue`; a dialog's Enter asks `enterRunsDefault`; `.dialog-button`, `button.button-danger` shared. End to end by keyboard (`tests/e2e/sync-setup.spec.ts`).
- **B-15:** the relay answers refusals whole (`infra/relay/refusals.ts`), proved through a quick tunnel (15 of 40 garbled before, 65 of 65 whole after). **Not deployed yet.**
- **ADR 141** (`uqr` for the QR code), **ADR 142** (refused and unreachable are one status: a browser can't tell them apart).

## Next: Phase 4, in this order

1. **Deploy B-15** (the owner): `infra/relay/README.md`'s three commands (rsync, `stage.sh`, `install.sh` with sudo); then the README's public refusal check.
2. **Settings → Sync** (ADR 137 decisions 4–7, ADR 142): the status from Evolu's `syncState` (`syncStateToOwnerSyncStatus`, `completeAt` for "Synced 2 min ago") behind a storage type, its words in core; the sidebar's dot ([UI-03]); the owner id to add for an allowlist relay; *Pause sync* and *Stop syncing on this device* (then *Set up sync…* comes back); *Add a device* with `uqr` (ADR 141). Sync errors aren't storage faults. Ask Evolu to keep close codes (ADR 142 decision 2; the owner's yes before filing).
3. **The web app on Cloudflare Pages** at `app.cinnabar.app` ([SYNC-14]) with the PWA basics ([UI-39], [UI-40]); B-16 first.
4. **Turn sync on for the owner:** export a backup first; rebuild the Mac app (its first launch moves the phrase to the Keychain: "Always Allow"; don't open an older build afterwards); the Mac's owner id into `CINNABAR_RELAY_OWNERS`.
5. **Deleting from the relay** (decisions 8, 10). 6. **Phase 4's exit:** conflict, reparent-race and chaos tests, 10+ minutes idle ([SYNC-12]); CI back on.

## Waiting on the owner

- Deploying B-15 to the VPS (needs your sudo).

## Also due

- **The periodic architecture review:** 7 days of active work after 2026-10-16, or Phase 4's exit, whichever is first (`docs/reviews/prompt.md`; it reads `docs/backlog.md` first).
- **Small backlog items** (B-10, B-14, B-17, B-21, B-22) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`) and runs the visual snapshots.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`. Its coverage map is its own; layout changes get their snapshot check on the Mac. Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **Others on the owner's relay** (family, friends): each their own account; add their owner ids to `CINNABAR_RELAY_OWNERS`.
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** read its changelog from the current version; the relay's `@evolu/nodejs` moves with the app's `@evolu/common` (`infra/relay/README.md`).

## Things to watch in daily use

- An edit that takes a task out of the view keeps it there for 5 s ([UI-46]); completing is instant, Undo in the toast (ADR 036).
- Subtasks inherit a parent's due date and deadline, so on that day the open branch shows in Today.
- Removing a task's only date or tag sends it back to the Inbox if never processed; a drop on the Inbox clears them.
- A click in a multi-selection waits 0.3 s for a double-click ([UI-55]); a second click at a row that just left is ignored for 0.5 s ([CMD-33]).
