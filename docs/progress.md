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

**Done in the ninety-ninth session** (eeb5729..): R-437, R-438 (named sweep limits); **unit 8e** (D144, [CMD-61], the hold): ADR 204 complete; deployed. The sync tests reach their relay by `[::1]` (another test's 127.0.0.1 server took its port: random 401/500s), with a check that every test server binds 127.0.0.1.

## Next

0. **perf:browser alone at load 3 (2026-11-13): all 8 passed** (completion 506/494 ms against 650, completing in a list 344/337 against 350, the minute 38 ms, 1,000 recurring completed 7.0 s Chromium / 1.2 s WebKit as 7d-3 measured): the full run of bb409a7's two budgets and a query ceiling were the load (19–46), not a regression.
1. **Build Phase 6** (ADR 200's build order). 1–8 deployed (5–8 on 2026-11-13). **Next: unit 9, notifications** (ADR 200 decisions 43–49, the spike's result in 49): its spec ([UI-105]–[UI-110]) first, with the points ADR 200 leaves open shown to the owner before building (the reminder's words; what a click on the morning summary opens; the plugin's version, the spike's an rc); then the planner, the settings, the Mac scheduler, the click, each reviewed; a full run; the owner's check on the Mac; then unit 10, the exit, with an architecture review (`docs/reviews/prompt.md`; the owner, 2026-11-13).
2. **Next scoped review** (ADR 170) at 6 product commits after ea7c373: 4 so far (`test:report`); with it `perf:sweep`. R-416 waits on the owner (should `perf:sweep` profile a step over its limit?).
3. **During the owner's week:** fix what the owner finds (deploy fixes as usual); watch **Evolu #777** (B-102).
4. **Phase 8, the agent, after Phase 7** (ADR 196): its plan is in `git show 346ca73:docs/progress.md`.
- `caffeinate -dims` at a session's start. B-106: a watch item for the owner's week. Check `uptime` before timings.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Deploy log (ADR 202)

- 2026-11-08 to 2026-11-10: Phase 6's units 1–4, each by the owner after its full run (web app, Mac app, iPhone): 1 from 7216a03, 2 from 8869b34, 3 from 7790aeb, 4 from e674526's product code.
- 2026-11-13: Phase 6's units 5–8 (the phrases, the one writer of completions, the recurrence engine, the repeat UI: ADR 204; R-437, R-438), deployed by the owner from 779e328 (product code of 27f2207, full run passed): web app, Mac app. Repeats can be set from here.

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
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app with an App Store exception (ADR 197), MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
