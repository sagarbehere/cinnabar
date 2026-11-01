# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-01, the seventieth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Its building is done but two of the slow-work checks; the storage-pressure check's test and the mid-phase review remain; then the owner's week of daily use (the exit, `docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D93); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the seventieth session:** every open scoped-review finding (R-296, R-300–R-315); on the way, kept values (LocalState) read, changed and written under one lock named for the database, every write too (`updateLocal`, `writeLocal`, D91; Evolu's reads fresh under it), one scheduler for "every N while shown" (`whileShown`: the sync check, the update check, today's tick); ADR 186 with its reviewer item and `test:perf`'s 1,000 against 10,000 (D92). The full run passed on 5104a88 (8.7 min; 41f2ec4's had failed only its speed steps, under outside load).

## Next

1. **The rest of ADR 186** (`docs/adr/186-checks-for-hidden-slow-work.md`, D92): the per-action ceilings (dev counters per queued job, queries and rows drawn after it, in `apps/app/src/dev.ts` through an `around` hook on `createRunner`; the e2e page fixture fails a job over them, as it fails a fault; measure the suite's most first, write the numbers in D92), then `perf:sweep` (every palette command at 10,000, Chromium 4×, both arrangements, a long task over 200 ms fails; `test:report` says when due).
2. **The 8-worker measurement** when the Mac is quiet. The two [UI-17] pause tests in `inbox.spec.ts` now take 12–13 s (the watched countdown, waited twice, R-311): a wait of the countdown and a little would do.
3. **The storage-pressure check** (`docs/phases.md`): (1) passed; (2) with the owner; (3) its automated test.
4. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings; it closes R-204–R-211's done status lines.
- **Proposed, waiting:** a pasted join code splits into phrase and relay ([UI-23]).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **Deployed by the owner (2026-11-01):** the relay and the web app on Evolu 8.24.1.
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account; the Mac app rebuilt on 8.24.1. The README's idle check (two devices idle 10 minutes, then an edit on each) once all run 8.24.1.
- **The iPhone:** F1 and the slider (I3) confirmed (2026-11-01); left: the iPad (Safari): K1, W1, W2, W3 and the finger sizes; auto-protect ([UI-40]) (`docs/reviews/2026-10-31-iphone-check.md`).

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
