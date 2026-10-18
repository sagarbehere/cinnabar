# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-18, end of the thirty-eighth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–3 | Done. Phase 3 in the owner's daily use; `docs/status.json` = `{"phase": 3}`. |
| **4 — sync on: the Mac app and the browser** | **In progress:** the data guards are done; the relay is a setting. Designed (ADR 137); the relay is live. |
| 5 — the iPhone · 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Done in the thirty-eighth session** (all pushed; details in `git log`):
- **ADR 138 unit 2 (B-02):** an editor's save takes only a `Changed<T>` (`packages/core/src/changed.ts`), made only by `changedFields` (which lays the repair patch under the changes) and `rowEditOf`; read-only, and a spread drops it. Signature `changed-brand`. B-19: the two diffs stay in ui until a second client needs them.
- **B-03:** every JSON column classified (`tests/integration/json-columns.test.ts`); a setting holds one scalar.
- **B-04:** each setting's reader is its write check (`SETTINGS`, typed by `SettingKey`); `stored-readers.test.ts` holds every `…Problem` check to a reader property test. It found three readers that threw (a view's JSON of the wrong form, options that aren't a list, a property without a key), fixed with `readViewJson`, `isFilter`, `readOptions`, which the import asks too. **[DATA-43]** (OQ-25, the owner: (a)): a stored date or time that isn't one reads as not set. B-20: entries derived from `SCHEMA`.
- **B-11:** the 14 operations without a two-replica test have one (`tests/sync/more-operations.test.ts`).
- **ADR 139 (accepted):** sync is set up in a dialog, not a first-launch flow.
- **The relay setting** (ADR 137 decisions 2, 9; B-18): `packages/core/src/relay.ts` in LocalState; Evolu opens local-only and `syncThrough(relay)` starts sync (the harness too); the CSP allows `wss:` anywhere, `ws:` on loopback. [SYNC-19], [SYNC-15], [SYNC-18], [UI-23] rewritten.

## Next: Phase 4, in this order

1. **The sync dialog** (ADR 139, accepted; it replaces ADR 137 decision 3's first-launch flow): no first-launch flow; Settings → Sync and ⌘K *Set up sync…* open one dialog, *Sync this account* (the relay, then the phrase and its warning) or *Join an account I use on another device* (the phrase and the relay; a device holding tasks offers *Export first*, then replaces its account); a one-line hint on an empty first list. [UI-23] rewritten in the commit that builds it. **First render two or three layouts and open them for the owner** (memory: show visuals). `setRelay`/`relayProblem` get exported then; the phrase leaves `localStorage` (`apps/app/src/storage.ts`).
2. **Settings → Sync** (ADR 137 decisions 4–7), reading Evolu's sync state (sync errors are no longer storage faults); B-15 before the status dot.
3. **The web app on Cloudflare Pages** at `app.cinnabar.app` ([SYNC-14]) with the PWA basics ([UI-39], [UI-40]); B-16 (Firefox's storage prompt) first.
4. **Turn sync on for the owner:** export a backup first; the Mac's owner id into `CINNABAR_RELAY_OWNERS` (`docs/process.md`).
5. **Deleting from the relay** (decisions 8, 10). 6. **Phase 4's exit:** conflict, reparent-race and chaos tests, 10+ minutes idle ([SYNC-12]); CI back on.

## Waiting on the owner

- Nothing (D10–D12 read and fine, 2026-10-18).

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
