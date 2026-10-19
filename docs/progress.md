# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-19, end of the fortieth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **In progress:** the data guards, the relay setting, the sync dialog, B-15 and Settings → Sync are done. Designed (ADR 137, 139–146); the relay is live. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the fortieth session** (all pushed; details in `git log`): Settings → Sync, in three units, each chosen from options rendered in the app's tokens.
- **The status** ([UI-76], [UI-77], ADR 143): a quiet dot in the sidebar's footer, short words only when something needs attention ("Can’t reach relay", "Relay full", "Sync paused"…), its full words its tooltip and name; offline, unreachable and refused are one status, shown after 5 s; it opens Settings → Sync (Status, Relay, Owner id with Copy). Storage reads Evolu's `syncState` into its own `SyncStatus` (`packages/storage/src/evolu/sync-status.ts`); core words it (`packages/core/src/sync-status.ts`). Copying is a declared key and a button, not a palette command (ADR 144, [CMD-01]).
- **Pause and Remove sync** ([UI-78], [UI-79], ADR 145): the switch *Sync on this device* (off is paused, kept until resumed); *Remove sync from this device* (the owner's name for ADR 137's "Stop syncing") asks once, forgets the relay, keeps the data.
- **Add a device** ([UI-80], ADR 146): a warning, then a QR code (`uqr`) holding `cinnabar-join:1?relay=…&phrase=…` until Done or Esc, or the 24 words (W); *Join* takes that text pasted. jsQR decodes it back in a test.
- Queued answers after Esc no longer act on a dialog that went back or closed (start, join, show the code, remove sync).

## Next: Phase 4, in this order

1. **The web app on Cloudflare Pages** at `app.cinnabar.app` ([SYNC-14]) with the PWA basics ([UI-39], [UI-40]); B-16 first.
2. **Turn sync on for the owner:** export a backup first; rebuild the Mac app (its first launch moves the phrase to the Keychain: "Always Allow"; don't open an older build afterwards); Settings → Sync shows the owner id to add to `CINNABAR_RELAY_OWNERS`.
3. **Deleting from the relay** (ADR 137 decisions 8, 10). 4. **Phase 4's exit:** conflict, reparent-race and chaos tests, 10+ minutes idle ([SYNC-12]); CI back on.
- Ask Evolu to keep close codes (ADR 142 decision 2): only with the owner's yes before filing.

## Waiting on the owner

- Nothing.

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
