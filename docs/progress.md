# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-31, the sixty-seventh session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass, the shell, the sizes, sheets, Settings as screens, quick add, menus, the selection mode, swipes, the lifecycle and touch on the iPad are built (history: `git log`, `docs/archive/progress-2026-10.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D90); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the sixty-sixth and sixty-seventh sessions** (the iPhone check's status lines say how, each to confirm on the iPhone): L1, L2, P1, I1, I2, P2, T1; L3 with B-78 (finger sizes on every phone screen and the iPad's desktop controls, `phone-screens.spec.ts`), W2 (the editor's side column below when narrow, D88), P3 with P4 and likely P5 (`row-height.ts`: 926 → 31 ms), the sync check (ADR 185). Speed: Mac WebKit ≈ iPhone; Chromium 2× as margin. Scratch probes stay out of `tests/`.

## Next

The owner's plan (2026-10-30): finish Phase 5's building, run the reviews and fix their findings; then the owner's week of daily use (the exit, `docs/phases.md`). In order:
0. **The iPad's layout** (the check's K1, W1, W3; tests at an iPad mini's 744×1133 and 1133×744): K1 sideways, the keyboard covers the date picker (a popover above the keyboard, as `--shown-top` does for the phone's sheets); W1 upright, the sidebar and a task's pane squeeze the list to ~150pt (what gives way at narrow widths: a decision under the delegation, D89); W3 Settings' tabs and Settings → Properties' panel past the right edge upright, its option rows sideways. Then P5 if the owner still sees a stale tap: a screen ignores a tap begun before it came.
1. **The scoped review** (ADR 170): due since 6 product commits after `docs/reviews/2026-10-31-scoped-review.md`; now about 14.
2. **Evolu 8.24.1** (#756 fixed; its API changed: prepared statements, an XChaCha dependency): upgrade by `infra/relay/README.md` (its idle check last; `test:chaos` before and after), then measure the import again (B-52). Its Liveness note still defers the idle request: ADR 185's check stays.
5. **The scoped review's open findings** (`docs/reviews/2026-10-31-scoped-review.md`): R-296, R-300, R-301, R-302 minor, one batch; R-297 decided (the four exceptions stand).
6. **The storage-pressure check** deferred from G3.
7. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings by ADR 170's severities; it closes R-204–R-211's status lines that are done (R-205, R-207, R-210 look so; R-209's tooltip part is done).
- **Accepted by the owner (2026-10-31), after the iPad's layout**: a reviewer item for a list scan in a per-row loop; ceilings on rows drawn and queries per action in the e2e tests; 1,000 vs 10,000 in `test:perf`; a separate `perf:sweep` (every command at 10,000, Chromium 4×, phone and desktop, a main-thread task over ~200 ms fails), run with each scoped review, before a device deploy, after a risky unit; `test:report` says when due. ADR first.
- **Proposed, waiting:** a pasted join code splits into phrase and relay ([UI-23]).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The iPhone and the iPad, for both sessions' fixes:** `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app` (from the Mac, once HEAD is pushed); on the iPhone remove the installed app and add it again from Safari (D86); then each fix's line in the iPhone check (10,000 tasks), and on the iPad the finger sizes and the editor upright.
- **The Evolu issue** (a periodic empty request, a reconnect-now): a draft from the sixty-seventh session, sent only if the owner wants; ADR 185 decision 4.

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
