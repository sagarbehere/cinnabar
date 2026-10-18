# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-18, end of the thirty-seventh session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **In progress:** data guards first. Designed (ADR 137); the relay is live. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the thirty-seventh session** (all pushed; details in `git log`):
- **Evolu 8.23.2** in the app and the relay (`@evolu/nodejs` 4.3.4, better-sqlite3 13 prebuilt, no compiler on the server), installed on the VPS; `/health` answers. #734 fixed upstream (ADR 096, 094 revisited). A change over 640,000 bytes is refused whole ([SYNC-02]). The app's transports name the owner (`?ownerId=`, [SYNC-15]); the test relay refuses one that doesn't.
- **B-01:** `PropId`/`PropKey` distinct types (signature `prop-brand`).
- **ADR 138 (accepted), unit 1:** every command call is typed by `CommandArgs` (`packages/core/src/commands/args.ts`); `BareCommandId`, `ArgsOf`/`ArgsThen`/`ArgsFor` refuse a union of commands whose arguments differ. `P` only opens its property's values; the pick sets them with `task.setProperty`. ESLint `method-signature-style: property` (a method's parameters are checked both ways).
- **Process (the owner's yes):** a review also covers later commits that change no product code (`review-fixed: <F-id>` for a docs fix); a follow-up pass reads only the previous findings and the new commits, on sonnet unless they have a `Sweep:` block.

## Next: Phase 4, in this order

1. **The data guards** (before the first synced write):
   - **ADR 138 unit 2, `Changed<T>` (B-02)** — designed, not started: a new core module `changed.ts` (`Changed<T>`, `asChanged`; signature `changed-brand` allows it only in `changedFields` and `rowEditOf`). `changedFields(opened, draft, stored)` lays `viewRepairPatch(stored)` under the changes (decision 5, moved from `apps/app/src/state/editor.ts`) and returns `Changed<ViewPatch>`; `rowEditOf` returns `Changed<RowEdit>`. `CommandArgs['view.save']` with an id takes `Changed<ViewPatch>`; `'task.rename'` takes `Changed<RowEdit> | { title: string }` (the detail pane's title alone, decision 6); `updateView`, `saveRowEdit` and `editTaskInRow` take the same. Write the `@ts-expect-error` tests first (a plain `ViewPatch`, a hand-built `RowEdit`).
   - **B-03** the whole-value JSON column allowlist (classify every `json` column of `SCHEMA`: one value per row, or ADR 084 decision 2's whole values; `task.recurrence` is unwritten until Phase 7); **B-04** tolerant readers per stored value (`readSetting<T>` casts today); **B-11** two-replica tests for the 14 uncovered operations.
2. **The relay setting and starting** (ADR 137 decisions 2–3): the relay in `LocalState`; [SYNC-19] and [UI-23] rewritten first; *Start using Cinnabar* / *I already use Cinnabar*; the CSP allows `wss:` to any host (decision 9). The setting's reader refuses a URL with a query (B-18).
3. **Settings → Sync** (decisions 4–7), reading Evolu's sync state (sync errors are no longer storage faults); B-15 before the status dot.
4. **The web app on Cloudflare Pages** at `app.cinnabar.app` ([SYNC-14]) with the PWA basics ([UI-39], [UI-40]); B-16 (Firefox's storage prompt) first.
5. **Turn sync on for the owner:** export a backup first; the Mac's owner id into `CINNABAR_RELAY_OWNERS` (`docs/process.md`).
6. **Deleting from the relay** (decisions 8, 10). 7. **Phase 4's exit:** conflict, reparent-race and chaos tests, 10+ minutes idle ([SYNC-12]); CI back on.

## Waiting on the owner

- D10–D12 in `docs/reviews/2026-10-17-delegated-decisions.md`, to read.

## Also due

- **The periodic architecture review:** 7 days of active work after 2026-10-16, or Phase 4's exit, whichever is first (`docs/reviews/prompt.md`; it reads `docs/backlog.md` first).
- **Small backlog items** (B-10, B-14, B-17) when their code is touched.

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
