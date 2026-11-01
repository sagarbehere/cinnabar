# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-01, the seventy-third session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building done ([UI-91], [UI-27] built in the 73rd session; `phase:exit`'s spec part passes); the mid-phase review's ★ findings before the owner's week of daily use (the exit, `docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D96); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the seventy-third session:** ADR 188 point 4 (the drop rules after the filter); B-89 (a click, right-click or long-press scrolls nothing; the completion list and the Trash too); **the mid-Phase 5 whole-repo review** (`docs/reviews/2026-11-01-architecture-review.md`: R-316–R-341, Q109–Q120; five reviewers; it stood in for the scoped review); **R-317** (Complete all over a task and its selected subtask failed; D94: a dropped subtask keeps its dropped parent; Delete's tops fresh, one `deleted_at` a step; `completeTaskTx`'s walk gone; guard `tests/integration/selection-operations.test.ts`); **R-318** ([UI-91] the share sheet, [UI-27] the phone's deadline chip, D95); B-85's sweep contexts written (8433fa7, not run).

## Next

1. **The full run** of f55e45d, first: 060d1d5's failed (two floating promises; [CMD-31]'s test swapping the file's core after a timeout), fixed in f55e45d, whose run was stopped for low memory (`fseventsd` held 15 GB: reboot first).
2. **`npm run perf:sweep` alone, on a quiet Mac** (load 9–88 all this session: another project's scans, `fseventsd`): both arrangements; now with B-85's contexts (every task selected, a 1,000+ Trash), so expect steps over 200 ms there: their numbers in D92, then B-85's fix. Also judge the four phone steps of 214–234 ms (*Delete task*, three redos) from the last loaded run. Then **the 8-worker measurement**, quiet too.
3. **The review's ★ findings, before the owner's week:** **R-319** (the selection judged by its rows in view: a core `selectionSummary`; with B-85 and R-321's `liveTasks`, which R-317 began), **R-316** (an iPad under a finger: `finger` in the state and context; Q109 is the owner's or the delegation's call: the reviewers recommend the selection mode, the menu's moves and the caret rule follow the finger), **R-322**, **R-328** (the view editor's draft; Q114).
4. Then the rest in the report's order of work (debt grouped by files; minor ones in a batch or to the backlog), then **B-88**.
- **Proposed, waiting:** a pasted join code splits into phrase and relay ([UI-23]).
- **The owner may want to check:** ADR 187 point 3 hides the + and *New task* in the Logbook, though `N` works there (Q117, R-339).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **Deployed by the owner (2026-11-01):** the relay and the web app on Evolu 8.24.1.
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account; the Mac app rebuilt on 8.24.1. The README's idle check (two devices idle 10 minutes, then an edit on each) once all run 8.24.1.
- **The storage-pressure check's (2)** (`docs/phases.md`): on the iPhone with sync on, one edit online and one in airplane mode, the app deleted and added again, *Join*: all back but the airplane-mode edit. (1) and (3) are done.
- **The iPhone:** F1 and the slider (I3) confirmed (2026-11-01); left: the iPad (Safari): K1 and W2 confirmed (2026-11-01), W1 to confirm again (1100px, 72nd session), W3 and the finger sizes; *Export* opening the share sheet on the real account ([UI-91], phases.md); ADR 187 (the + on the iPad, the made task shown on the iPhone) and ADR 188 (⇧← ⇧→, the "⋯"); auto-protect ([UI-40]) (`docs/reviews/2026-10-31-iphone-check.md`).

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
