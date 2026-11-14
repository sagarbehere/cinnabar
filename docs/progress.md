# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-14, the hundred-and-fourth session._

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
**Done in the 104th session** (1b55082..HEAD, each unit reviewed): B-149 (a row's long-press menu painted first); OQ-27 closed (the iPad by finger; a long-press selects no text on any menu's trigger); the entry row opens where its task lands ([CMD-29]: a pinned view's parent, a date group); Evolu 8.27.2 / web 3.7.1 (B-102: bulk writes 13–53 % shorter; what's left waits on Evolu #757); a test race after Select fixed. Deployed (log below). New: B-150, B-151 (next B-152); next D163.
**Phase 6's exit, the agent's side, done:** `phase:exit`, `test:chaos`, `perf:sweep` (2026-11-14); the full run of the deployed 2daa98d passed (its unit tests timed out at a load of 28 during the owner's build, and passed rerun alone at 6).
0. **The owner's week of repeats** from 2026-11-13 (2026-11-20 at the earliest); fix what the owner finds. Then `phase:exit` on the last commit, and the owner records the exit.
1. **A scoped review is due** (26 product commits since 2026-11-13's review; ADR 170), with `perf:sweep`: next session. Its notes from today: [UI-85] says nothing of a tap in Select's paint wait (review-8 F1 of 2daa98d); two tests write the selection bar's locator by hand; `no-floating-promises` has three exceptions (§7: consider a never-rejecting `enqueue` type).
2. **R-443** and the readiness list with Phase 7's first ADR (the owner leans to a free Apple ID first, the $99 program once it works; B-143 at a build of the Mac app).
- Watch the plugin's #406 and Evolu #757 (B-102). **Phase 8**, the agent, after Phase 7 (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Deploy log (ADR 202)

- 2026-11-08 to 2026-11-13: units 1–9 and the smoke test's fixes (`git log` of this file).
- 2026-11-14: everything after d492091 (ADR 206's panel, the date headings, P2 in Settings, Select and a row's long-press menu, the iPad's text selection, the entry row, Evolu 8.27.2 / web 3.7.1), by the owner from 2daa98d, web and Mac app (`--without-full-run`: 2a6d4a8's run failed on two things only, 2daa98d's own tests proved their fixes; its full run then passed); the relay redeployed on Evolu 8.27.2 just before.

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
