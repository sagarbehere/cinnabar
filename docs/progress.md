# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-31, the sixty-eighth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass, the shell, the sizes, sheets, Settings as screens, quick add, menus, the selection mode, swipes, the lifecycle and touch on the iPad are built (history: `git log`, `docs/archive/progress-2026-10.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D91); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the sixty-sixth and sixty-seventh sessions** (the iPhone check's status lines say how, each to confirm on the iPhone): L1, L2, P1, I1, I2, P2, T1; L3 with B-78 (finger sizes on every phone screen and the iPad's desktop controls, `phone-screens.spec.ts`), W2 (the editor's side column below when narrow, D88), P3 with P4 and likely P5 (`row-height.ts`: 926 → 31 ms), the sync check (ADR 185).

## Next

The owner's plan (2026-10-30): finish Phase 5's building, run the reviews and fix their findings; then the owner's week of daily use (the exit, `docs/phases.md`). In order:
0. **Done in the sixty-eighth session:** confirmed on the iPhone: L1 (20px room), P2 (150 ms for iOS's back-swipe picture), icons scaling with the text size; to confirm on the iPad: W1, W3, K1 (D90); the slider (I3) on the iPhone. The snapshot tool: strict since the last push (ADR 110).
1. **The full run in parallel, first** (the owner's yes, 2026-10-31; 13 min, stages serial, 14 cores): verify:quick's checks side by side; the e2e cap (4) to the largest of 6/8/10 with no new FLAKY (repeated); Evolu, visual beside e2e; the speed stages alone, last.
   Then P5 only if a stale tap still shows on the iPhone.
2. **The scoped review's findings** (`docs/reviews/2026-10-31-scoped-review-2.md`, up to 444ae5c): R-303 debt, a unit ("what is shown" read two ways: the completion list can rise under the status bar); R-304–R-310 minor, one batch with item 5's R-296, R-300–R-302. R-304's signature and R-306's one scheduler: yes (the owner, 2026-10-31).
3. **Evolu 8.24.1** (in Phase 5, off the critical path: the owner's 10,000-task import is acceptable, 2026-10-31) (#756 fixed; API changed): upgrade by `infra/relay/README.md` (its idle check last; `test:chaos` before and after), then measure the import again (B-52). Its Liveness note still defers the idle request: ADR 185's check stays (asked upstream, evoluhq/evolu#768, with a reconnect-now for B-76).
5. (with 2) R-296, R-300, R-301, R-302 of `docs/reviews/2026-10-31-scoped-review.md`; R-297 decided (the four exceptions stand).
6. **The storage-pressure check** (defined in `docs/phases.md`, 2026-10-31): (1) passed; (2) with the owner; (3) a test.
7. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings; it closes R-204–R-211's done status lines.
- **Accepted by the owner (2026-10-31), after Evolu**: a reviewer item for a list scan in a per-row loop; ceilings on rows drawn and queries per action in the e2e tests; 1,000 vs 10,000 in `test:perf`; a separate `perf:sweep` (every command at 10,000, Chromium 4×, both layouts, fails on a main-thread task over ~200 ms) with each scoped review, before a device deploy, after a risky unit; `test:report` says when due. ADR first.
- **Proposed, waiting:** a pasted join code splits into phrase and relay ([UI-23]).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The iPhone and the iPad:** `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app` (from the Mac, once HEAD is pushed; no re-add needed since the 20px build); each open status line in `docs/reviews/2026-10-31-iphone-check.md` (10,000 tasks); on the iPad (Safari) K1, W1, W2, W3 and the finger sizes.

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
