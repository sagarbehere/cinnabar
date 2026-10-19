# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-19, during the forty-first session (rewritten as it goes, so a stalled session resumes from here)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **In progress.** The web app is live at `https://app.cinnabar.app`; the owner's Mac app and a browser sync through `wss://sync.cinnabar.app` (checked by hand, 2026-10-19). |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the forty-first session** (details in `git log`):
- **ADR 147** (the web app): `scripts/lib/csp.ts`, one policy for every build, `_headers` for Pages ([SYNC-22]); e2e tests fail on a refusal (they found fonts and reka's viewport style refused, the Mac app too: fixed); a precaching service worker (vite-plugin-pwa), offline launch ([UI-39]); the app's icon (a tick in a circle) from the tokens, `npm run gen` then `npm run icons`; the update banner across the window, *Reload* / × ([UI-81]); `npm run deploy:web -- --project cinnabar` (main, committed, pushed only).
- **ADR 148** (B-16): the browser is asked to keep the data at *Start syncing*, after a *Join*, and from Settings → Data ([UI-40]); none of it in the desktop app.
- **ADR 149**: Add a device's *Copy* (⌘C) copies the code's text for *Join*; a selection of the words leaves out their numbers.
- **ADR 150** + ADR 147 decision 5 amended: Settings → General's *Version* (date · hash; `CINNABAR_VERSION` names a packaged build) ([UI-82]); a visible window looks for a new version every 15 minutes. The full run's e2e now uses the built app (the owner, after the experiment).
- Budgets raised (ADR 134): `architecture.md` 28 KB, `process.md` 14 KB. The zone's RUM is off (`docs/process.md`).

## Next, in this order

1. **The flags unit** (the owner chose A of images 15–17): Inbox and Someday rows in the bulk pane as menus (Yes / No / As parent, "Mixed" while tasks differ), as the single pane; *Mark processed* in the right-click menu and as a bulk button; palette commands for both flags; and the bug labelling "As parent" from the task's own value ("Not set (no)" after No) instead of the parent's. Spec [UI-51], [UI-44].
2. **Then the first full run on the new setup** (e2e on the built app, `E2E_BUILT`; ~30% faster in the experiment, 8 workers starved WebKit). Full runs every 2–4 units; a deploy waits for one only for service-worker or policy changes (`docs/process.md`).
3. **B-24, measured once:** the app's heap after loading (own data, `?seed=large`), idle CPU (sync on/off), heap growth over view switches; the owner saw 95 MB and ≤0.24% CPU in Firefox's `about:processes`.
4. Phase 4's rest: **deleting from the relay** (ADR 137 decisions 8, 10); **the exit:** conflict, reparent-race and chaos tests, 10+ minutes idle ([SYNC-12]), with B-24's budget beside it; CI back on.
- Ask Evolu to keep close codes (ADR 142 decision 2): only with the owner's yes before filing.

## Waiting on the owner

- Trying the update banner and the version line on the live site (deployed 2026-10-19 at 2f6aff1).
- The next Mac build the owner opens asks for the Keychain once ("Always Allow"): each debug build is a new ad-hoc signature; the first build to keep the phrase made the item itself, so it didn't ask.

## Also due

- **The periodic architecture review:** 7 days of active work after 2026-10-16, or Phase 4's exit, whichever is first (`docs/reviews/prompt.md`; it reads `docs/backlog.md` first).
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
