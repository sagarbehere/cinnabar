# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-14, the hundred-and-third session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–5 | Done; Phase 5's exit recorded 2026-11-13 by the owner, its week of use merged into Phase 6's (`docs/status.json` = `{"phase": 6}`). |
| **6 — times of day, recurrence, notifications** | **Building** (ADR 200). Units 1–9 built and deployed; unit 10, the exit, next. **Delivered unit by unit** (ADR 202): each unit deploys to the owner's devices once reviewed and a full run passed (`docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started (ADR 199). Xcode 27.2 installed 2026-11-13; the owner leans to the $99 program and TestFlight (his wife, then friends). |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D163); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**The architecture review of 2026-11-13** (`docs/reviews/2026-11-13-architecture-review.md`): 36 of 38 done (each Status line says so).
**Done in the 103rd session** (e128435..HEAD, each unit reviewed): R-464, R-465, R-467–R-469, R-471 (D161), R-473, R-474 (D162), B-138; R-416; the speed budgets at about twice what is measured (the owner: only gross slowness counts; ADR 186 amended); ADR 206 (a built-in field opens in Settings → Properties' panel); date groups' headings say Today, Tomorrow, Yesterday ([VIEW-18]); P2 on the phone for Settings' panels and Select. New: B-147, B-149, B-150 (next B-151).
**Phase 6's exit, the agent's side, done (2026-11-14):** full run (d492091), `perf:sweep` (D92), `test:chaos`, `phase:exit` passed.
0. **Next, from the owner's week of use:** B-149 (P2 for a row's long-press menu; the owner chose to fix it: its plan in the backlog), then the owner's next findings; then a full run at a low load (held by the owner 2026-11-14 while findings come) and a deploy: everything after d492091 waits on it.
1. **The owner's side of the exit:** deployed from d492091 or later, web and Mac app (2026-11-14); **the Mac's check of a fixed time set in another zone passed 2026-11-14** (by computer use, every step as expected); left: the week of repeats from 2026-11-13 (2026-11-20 at the earliest). Then the owner records the exit.
2. **R-443** and the readiness list with Phase 7's first ADR; R-463's second half (B-143) at a build of the Mac app.
- **During the owner's week:** fix what the owner finds; watch the plugin's #406, and Evolu #757 (B-102: #777 answered, Evolu upgraded to 8.27.2 / web 3.7.1 on 2026-11-14; the relay's pin moved with it, its VPS deploy not yet, compatible meanwhile).
- **Phase 7** starts with its ADR (Q125–Q132 as answered; R-443, the readiness list), a storage spike (Q127). **Phase 8**, the agent, after it (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Deploy log (ADR 202)

- 2026-11-08 to 2026-11-13: units 1–8 (`git log` of this file), units 5–8 from 779e328 after their full run.
- 2026-11-13: Phase 6's unit 9 (notifications: the planner, Settings → Notifications, the Mac scheduler, the click; the Mac app now macOS 13+), deployed by the owner from 7b518e1 (product code of 43d227f), web app and Mac app, **before its full run** (the load held it); the full run follows, and any fix deploys as usual.
- 2026-11-13: the smoke test's fixes (a refusal shown live; a click opens Today), by the owner from 2fd92b4.

## Waiting on the owner

- **A week of daily use with repeats** (Phase 6's exit; Phase 5's week merged into it, 2026-11-13): the Mac, the browser and the iPhone, without data loss (2026-11-20 at the earliest); then the owner records the exit. Unit 10's Mac checks passed (2026-11-13, 2026-11-14).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; Xcode 27.2 installed and active (the owner, 2026-11-13, ahead of Phase 7; its ADR records it), no Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app with an App Store exception (ADR 197), MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
