# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-13, the hundredth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building, reviews and every check by hand done (the last, 2026-11-04). **The owner's rolling week of daily use** (started 2026-11-04; any 7 days in a row across builds, ADR 202) is the exit (`docs/phases.md`). |
| **6 — times of day, recurrence, notifications** | **Building** (ADR 200; its storage, section E, accepted 2026-11-08). Unit 1 done (1a–1c). **Delivered unit by unit** (ADR 202): each unit deploys to the owner's devices once reviewed and a full run passed (`docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started (ADR 199; first: Xcode vs the standing decision). |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D145); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the hundredth session** (b484cb4..): perf:browser alone at load 3, all passed (bb409a7's misses were load). **Unit 9, notifications, built and reviewed** (9a 78eec7d planner and spec [UI-105]–[UI-110]; 9b d3864f8 Settings → Notifications; 9c 7071c01 the Mac scheduler, tauri-plugin-notifications =0.5.0-rc.16; 9d 8e5abda the click, 8b7af42 a cold-launch click's fix). The owner settled ADR 200's open points (decisions 43, 47, 49); D145–D147.

## Next

1. **Unit 9 (deployed by the owner 2026-11-13, before its full run): the full run, then the owner's check.** The full run waits for a low load (finzytrack's TLC model checker held 14 cores, load 40–95, 2026-11-13). The owner's check on the Mac (the signed debug build): turn on Settings → Notifications; a reminder at a do time with the app quit; the morning summary; a click on each (it opens the task; the summary opens Today); a task completed elsewhere then clicked ("Already completed · next …"). Then **unit 10, the exit**, with an architecture review (`docs/reviews/prompt.md`; the owner, 2026-11-13).
2. **The scoped review is due** (ADR 170: over 6 product commits after ea7c373), with `perf:sweep` at a low load. R-416 waits on the owner (should `perf:sweep` profile a step over its limit?).
3. **During the owner's week:** fix what the owner finds (deploy fixes as usual); watch **Evolu #777** (B-102).
4. **Phase 8, the agent, after Phase 7** (ADR 196): its plan is in `git show 346ca73:docs/progress.md`.
- `caffeinate -dims` at a session's start. B-106: a watch item for the owner's week. Check `uptime` before timings.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Deploy log (ADR 202)

- 2026-11-08 to 2026-11-10: units 1–4 (`git log` of this file for their commits).
- 2026-11-13: units 5–8 (recurrence, ADR 204), by the owner from 779e328, after their full run.
- 2026-11-13: Phase 6's unit 9 (notifications: the planner, Settings → Notifications, the Mac scheduler, the click; the Mac app now macOS 13+), deployed by the owner from 7b518e1 (product code of 43d227f), web app and Mac app, **before its full run** (the load held it); the full run follows, and any fix deploys as usual.

## Waiting on the owner

- **The week** (Phase 5's exit, started 2026-11-04): on the iPhone, erase the example tasks and *Join* the real account; daily use on the Mac, the browser and the iPhone, without data loss; the README's idle check (two devices idle 10 minutes, then an edit on each). Then record the exit (`npm run phase:exit`, `docs/status.json`).
- **Everything else by hand is done** (2026-11-04; the list: `git log` of 2cf6fe3, 0754a4f). B-119 left by the owner.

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
