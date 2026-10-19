# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-19, end of the forty-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **In progress.** The web app is live at `https://app.cinnabar.app`; the owner's Mac app and a browser sync through `wss://sync.cinnabar.app` (checked by hand, 2026-10-19). |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the forty-first session** (all pushed; details in `git log`):
- **ADR 147** (the web app): one policy for every build (`scripts/lib/csp.ts`, `_headers`, [SYNC-22]); a precaching service worker, offline launch ([UI-39]); the icon (a tick in a circle, `npm run gen` then `npm run icons`); the update banner ([UI-81]), a visible window looking every 15 minutes; `npm run deploy:web -- --project cinnabar` (main, pushed only).
- **ADR 148** (B-16): the browser asked to keep the data at sync start, after Join, from Settings → Data ([UI-40]). **ADR 149**: Add a device's *Copy*. **ADR 150**: Settings → General's *Version* (date · hash; `CINNABAR_VERSION` names a packaged build).
- **ADR 151**: Inbox and Someday menus for several tasks ([UI-51]); "As parent (…)" names the parent's value ([UI-44], `tasks_v`'s `__parent`/`__pfrom`); ⌘K "Inbox: …"/"Someday: …" ([CMD-52]); *Mark processed* in the right-click menu.
- **The full run's e2e uses the built app** (`E2E_BUILT`): 8.3 → 5.7 min, the run 12.4 → 10.1 min, and the Mac's run tests the exact web policy. Full runs every 2–4 units; a deploy waits for one only for worker or policy changes (`docs/process.md`).
- **B-24 measured**: heap 5.5–11 MB, idle CPU ~0.03%, no leak over 1,200 view switches; the budget comes with Phase 4's exit.
- Budgets raised (ADR 134): `architecture.md` 28 KB, `process.md` 14 KB. The zone's RUM is off (`docs/process.md`).

## Next: Phase 4's rest, in a fresh session

0. **First, the web app's favicon** (the owner, 2026-10-19): the tab shows none (the page names no `rel="icon"`; the icon is only the manifest's and the Apple touch icon). `npm run gen` writes `favicon.svg` from `scripts/lib/app-icon.ts` and the tokens, `npm run icons` a 32 px PNG fallback, `headTags` links both; a test that the page names them and they exist ([UI-39]).
1. **Deleting from the relay** (ADR 137 decisions 8, 10), with B-26 (one Evolu protocol across the running relay and apps: an upgrade procedure, and `deploy:web` warning on a mismatch) and B-25 (a stable signature for Mac debug builds, so the Keychain stops asking after each rebuild).
2. **Phase 4's exit:** conflict, reparent-race and chaos tests, 10+ minutes idle ([SYNC-12]) with B-24's budget beside it; CI back on; the periodic architecture review (due at the exit).
- Ask Evolu to keep close codes (ADR 142 decision 2): only with the owner's yes before filing.

## Waiting on the owner

- Trying the update banner and the version line on the live site.
- The next Mac build the owner opens asks for the Keychain once ("Always Allow"): each debug build is a new ad-hoc signature.

## Also due

- **Small backlog items** (B-10, B-14, B-17, B-21, B-22, B-23) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`) and runs the visual snapshots.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`. Its coverage map is its own; layout changes get their snapshot check on the Mac. Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`, 2026-10-19). Others (family, friends): each their own account; add their owner ids to `CINNABAR_RELAY_OWNERS` (`ssh -t … "sudo sed -i 's/^CINNABAR_RELAY_OWNERS=.*/&,<id>/' /etc/cinnabar-relay/env && sudo systemctl restart cinnabar-relay"`).
- **The web app:** deployed by the owner from the Mac (`docs/process.md`, the web app section; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** read its changelog from the current version; the relay's `@evolu/nodejs` moves with the app's `@evolu/common` (`infra/relay/README.md`).

## Things to watch in daily use

- An edit that takes a task out of the view keeps it there for 5 s ([UI-46]); completing is instant, Undo in the toast (ADR 036).
- Subtasks inherit a parent's due date and deadline, so on that day the open branch shows in Today.
- Removing a task's only date or tag sends it back to the Inbox if never processed; a drop on the Inbox clears them.
- A click in a multi-selection waits 0.3 s for a double-click ([UI-55]); a second click at a row that just left is ignored for 0.5 s ([CMD-33]).
