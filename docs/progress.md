# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-01, the seventy-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Its building and its checks are done; the sweep's findings (B-86, B-87) and the mid-phase review remain; then the owner's week of daily use (the exit, `docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D93); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the seventy-first session:** ADR 186 built whole (D92): the per-job ceilings (75 queries, 90 rows; measured over the suite, `job-ceilings.ts`) and `npm run perf:sweep` (every palette command at 10,000 tasks, Chromium 4× slower, both arrangements, its undo and redo too; coverage checked against the registry), due with each scoped review. Its first findings: Move to… read every task decoded (565–740 ms, fixed), its branches walked per task (fixed); the Trash's reads growing with it (B-86) and Move to… on the phone (B-87) open. The storage-pressure check's (3) automated (a real quota refusal in Chromium). The [UI-17] pause tests 9.5 s, from 12–13. B-84: a sync test's relay 400, once, under load. The full run of 014ac68 failed only on four floating promises and one FLAKY, both fixed in 8c926a2 with their own checks.

## Next

1. **W1 again (the owner, 2026-11-01, in conversation):** on the 13" iPad Pro upright (1032 points) the sidebar stays beside a task's pane and the list is 376 points, squeezed: D90's cutoff (976px) is too low. The owner's decision: the sidebar gives way upright on every iPad, and sideways it stays; the same by window width on the desktop (a narrow Mac window alike). Cutoff to about 1100px (the list at least ~440; an 11" sideways, 1194, keeps the sidebar): [UI-05], D90, `AppShell.vue`, an e2e test at 1032 and 1376 wide.
2. **B-86, then B-87** (`docs/backlog.md`): the Trash's jobs at 117–405 queries, growing with it (find the per-item read; a test with hundreds in the Trash); *Move to…* 671 ms in the phone's arrangement. Then `npm run perf:sweep` again, alone: it should pass both arrangements (the desktop's longest was 204 ms, *Delete task*'s undo, on the line).
3. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings; it closes R-204–R-211's done status lines. The scoped review is due too (its line in `test:report`): the whole-repo review covers it.
4. **The 8-worker measurement** when the Mac is quiet (load was 27 most of this session).
5. **B-85** (operations over a large selection read per task): measure with a select-all sweep context first.
- **Proposed, waiting:** a pasted join code splits into phrase and relay ([UI-23]). ADR 187 accepted: build it after W1, its point 4 first; then ADR 188 (accepted: collapse all per view, read once at start; the desktop's view menu; the drop rules beside the filter).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **Deployed by the owner (2026-11-01):** the relay and the web app on Evolu 8.24.1.
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account; the Mac app rebuilt on 8.24.1. The README's idle check (two devices idle 10 minutes, then an edit on each) once all run 8.24.1.
- **The storage-pressure check's (2)** (`docs/phases.md`): on the iPhone with sync on, one edit online and one in airplane mode, the app deleted and added again, *Join*: all back but the airplane-mode edit. (1) and (3) are done.
- **The iPhone:** F1 and the slider (I3) confirmed (2026-11-01); left: the iPad (Safari): K1 and W2 confirmed (2026-11-01), W1 to redo (Next 1), W3 and the finger sizes; auto-protect ([UI-40]) (`docs/reviews/2026-10-31-iphone-check.md`).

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
