# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-01, the seventy-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building done; ADR 188's point 4 and the mid-phase review remain; then the owner's week of daily use (the exit, `docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D94); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the seventy-second session:** W1 again (the sidebar gives way under 1100px; D90 amended). The dark theme's toast, drag hint, backdrop and drag shadows (`--toast`, `--scrim`, `--shade`; the owner's report). ADR 187 whole: the phone's sheet shows the task made ([UI-25]); the + under a finger at any size and *New task* in the header with a mouse ([UI-96]; neither in the Logbook). B-86: writes over a branch or a list read their rows together (`readAheadTx`, `chunks.ts`); B-88 holds the type change's per-value reads. B-87 no longer reproduces (the phone sweep: *Move to…* under 155 ms; 42b9e81's read). ADR 188 points 1, 2, 3, 5: folds per view (`folds.ts`, `state/folding.ts`), *Collapse all* `⇧←` / *Expand all* `⇧→` (D93: ⌥⌘ arrows switch a browser's tabs), one "⋯" view menu on every device.

## Next

1. **ADR 188 point 4:** the view editor's "When a task is added or dropped here" card into the main column after Filter ([UI-21]; on the phone after the filter); snapshots.
2. **The full run** (`npm run verify:commit`) on this session's last commit, and **`npm run perf:sweep` alone** (both arrangements): the phone sweep of 2026-11-01 ran under load 15 (another project's checks) with four steps 214–234 ms (*Delete task* and three redos): rerun when the Mac is quiet before judging them.
3. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings; it closes R-204–R-211's status lines. It covers the scoped review due (its line in `test:report`).
4. **The 8-worker measurement** when the Mac is quiet (load 15–97 this session, mostly other work).
5. **B-85** (operations over a large selection), then **B-88** (a property's type change).
- **Proposed, waiting:** a pasted join code splits into phrase and relay ([UI-23]).
- **The owner may want to check:** ADR 187 point 3 hides the + and *New task* in the Logbook, though `N` works there ([CMD-20]: made completed); the ADR's list was kept.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **Deployed by the owner (2026-11-01):** the relay and the web app on Evolu 8.24.1.
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account; the Mac app rebuilt on 8.24.1. The README's idle check (two devices idle 10 minutes, then an edit on each) once all run 8.24.1.
- **The storage-pressure check's (2)** (`docs/phases.md`): on the iPhone with sync on, one edit online and one in airplane mode, the app deleted and added again, *Join*: all back but the airplane-mode edit. (1) and (3) are done.
- **The iPhone:** F1 and the slider (I3) confirmed (2026-11-01); left: the iPad (Safari): K1 and W2 confirmed (2026-11-01), W1 to confirm again (1100px, 72nd session), W3 and the finger sizes; ADR 187 (the + on the iPad, the made task shown on the iPhone) and ADR 188 (⇧← ⇧→, the "⋯"); auto-protect ([UI-40]) (`docs/reviews/2026-10-31-iphone-check.md`).

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28, B-29) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
