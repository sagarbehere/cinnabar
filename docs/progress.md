# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-23, the fifty-fourth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass is done ([UI-24]–[UI-27], [UI-32], [UI-83]–[UI-91]; ADR 172–175); the guards before any screen are built (the size rule, the phone project, the touch-path test, the 44px and 16px checks); the owner's iPhone bugs (a), (b) fixed and pushed. |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D47; next D48); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the fifty-fourth session (speed at 10,000 tasks):** B-47 (ADR 177: no job released, "Working…" [UI-92]); B-48 (ADR 178: Evolu's `id` indexes; the browser benchmark `perf:browser`); B-51's first parts (ADR 179: `tasks_v` walked up for known tasks, property columns as scalars, `groupBy`, the outline only what it shows); the scoped review of 2add560 (R-241–R-247: fixed or B-55–B-57). Browser at 10,000 tasks, Chromium: a view's first open 1.5–5.9 s → 0.08–0.17 s, a completion 2 s → 0.05 s, a start 10.9 → 0.83 s; the import unchanged (7–16 s). ADR 180 (a new row's empty columns) measured 12%: not built, with the owner.

## Next

The owner (2026-10-23): "all queries to the database must be without any egregious slowdowns", "near instantaneous" (about 100 ms). In order:

1. **The owner's answers:** ADR 180 (recommended: not built); B-57 (two values for one task and property: refuse the file, or repair); B-54 (`no-floating-promises` full-run only, or cheap on staged files).
2. **B-51 / B-55, a view and a keystroke under 100 ms:** keep the tree over every task between reads until the data changes (or build it once per change), then point [UI-37]'s budget at `displayOutline` and delete `queryOutline` (B-55). The floor today: about 43 ms native per read.
3. **The start (0.83 s):** repairs 140 ms on Evolu (a dozen whole-table queries), the schema 45, the counts 53; the rest is loading the page and Evolu's worker. **Scrolling** on the iPhone: its row loads now read only their tasks (ADR 179); measure it.
4. **B-49** ("Importing N tasks…", spec first) and **B-52** (profile Evolu's cost per row). Then ADR 176 (erase this device's data: spec IDs, then the build; stop and ask if the old database's files can't be deleted safely).
5. **The phone's shell and screens** (ADR 172, R-204's order); OQ-26 before the sheet; ADR 175's measurement before the lifecycle.
6. **The owner's iPhone steps:** the timings again (Q100), B-50's stray tick, R-206 on the device, join with the scanner.
7. **Sizes:** `docs/architecture.md` and `docs/process.md` are at their budgets (B-43).

**How each unit goes** (the owner, 2026-10-20): its ADR or spec edit first; build; `verify:fast`; commit (a `Sweep:` block for a class); a fresh reviewer (Opus with a `Sweep:`); record its result (`review:record`) before committing anything else (a commit on top makes the record refuse); fix, re-review; push. The full run after a unit's review, about every 6 units, never beside a review. Group small findings that share files or a theme.

## Waiting on the owner

- To read: `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D42; D38 changes Q91's "one width" to two tokens and a pointer test, so an iPhone sideways is a phone; D39: Q103 is *Move to…*; D40: Settings → Data's new words), ADR 172–175, ADR 161–169 and ADR 052's 2026-10-22 amendment, ADR 133 decision 5. To decide: B-36 (`command-id-list`'s four exceptions); B-39 (`group.create` has no caller)

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28, B-29) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/process.md`).
- **The web app:** deployed by the owner from the Mac (`docs/process.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** `infra/relay/README.md`'s procedure (ADR 153), its idle check last (ADR 156); `deploy:web --relay` warns on a protocol mismatch; `npm run test:chaos` before and after.

Things to watch in daily use: `docs/archive/progress-2026-10.md`.
