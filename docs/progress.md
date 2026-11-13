# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-13, the hundred-and-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–5 | Done; Phase 5's exit recorded 2026-11-13 by the owner, its week of use merged into Phase 6's (`docs/status.json` = `{"phase": 6}`). |
| **6 — times of day, recurrence, notifications** | **Building** (ADR 200). Units 1–9 built and deployed; unit 10, the exit, next. **Delivered unit by unit** (ADR 202): each unit deploys to the owner's devices once reviewed and a full run passed (`docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started (ADR 199). Xcode 27.2 installed 2026-11-13; the owner leans to the $99 program and TestFlight (his wife, then friends). |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D157); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the hundredth session** (b484cb4..): perf:browser alone at load 3, all passed (bb409a7's misses were load). **Unit 9, notifications, built and reviewed** (9a 78eec7d planner and spec [UI-105]–[UI-110]; 9b d3864f8 Settings → Notifications; 9c 7071c01 the Mac scheduler, tauri-plugin-notifications =0.5.0-rc.16; 9d 8e5abda the click, 8b7af42 a cold-launch click's fix). The owner settled ADR 200's open points (decisions 43, 47, 49); D145–D147.

## Next

**The architecture review of 2026-11-13 is written** (`docs/reviews/2026-11-13-architecture-review.md`, at 005f6c1, six reviewers; it stands in for the scoped review due): R-439–R-476, Q121–Q132 for the owner, D148–D156 under the delegation. Its order of work:
1. **The full run** at a low load (unit 9 never had one), then `perf:sweep` alone (its result to D92).
2. **R-439** ★ (reminders from an earlier launch can't be withdrawn: the plugin's `pending()` lists only this process's; D155) with R-462, R-463; **R-440, R-442, R-441, R-470** (the plan a job of its own; a cold click beats the restore; one way to open from outside the list) with B-90; **R-444, R-456, R-457, R-453**.
3. **Unit 10, the exit** (R-447): [DATA-19]'s test, [UI-109] manual, Phase 6's exit in `phases.md`; R-454, R-450 (after Q121), R-476; the owner's checks (a fixed time set in another zone on the Mac; the week of repeats from 2026-11-13); `npm run phase:exit`.
4. Then R-448, R-449 (two clocks, chaos), the rest grouped by files; R-445, R-446 after Q122, Q123.
- **During the owner's week:** fix what the owner finds; watch **Evolu #777** (B-102). R-416 waits on the owner.
- **Phase 7** starts with its ADR (Q125–Q132; R-443, the readiness list), a storage spike (Q127). **Phase 8**, the agent, after it (ADR 196; B-141, B-142).
- `caffeinate -dims` at a session's start. Check `uptime` before timings.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Deploy log (ADR 202)

- 2026-11-08 to 2026-11-10: units 1–4 (`git log` of this file for their commits).
- 2026-11-13: units 5–8 (recurrence, ADR 204), by the owner from 779e328, after their full run.
- 2026-11-13: Phase 6's unit 9 (notifications: the planner, Settings → Notifications, the Mac scheduler, the click; the Mac app now macOS 13+), deployed by the owner from 7b518e1 (product code of 43d227f), web app and Mac app, **before its full run** (the load held it); the full run follows, and any fix deploys as usual.
- 2026-11-13: the smoke test's fixes (a refusal shown live; a click opens Today), by the owner from 2fd92b4.

## Waiting on the owner

- **A week of daily use with repeats** (Phase 6's exit; Phase 5's week merged into it, 2026-11-13): the Mac, the browser and the iPhone, without data loss. Then the checks of unit 10 (a fixed time set in another zone on the Mac).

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
