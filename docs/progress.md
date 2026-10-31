# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-31, the sixty-sixth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass, the shell, the sizes, sheets, Settings as screens, quick add, menus, the selection mode, swipes, the lifecycle and touch on the iPad are built (history: `git log`, `docs/archive/progress-2026-10.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): log each choice the decisions file (`docs/reviews/2026-10-20-decisions.md`) doesn't settle in `docs/reviews/2026-10-20-delegated-decisions.md` (D1–D85; next D86); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's own checks.

**Done in the sixty-sixth session** (the iPhone check; each to confirm on the iPhone): L1 (a solid status bar, D86: re-add the app), L2 (a drawn "‹"), P1 (a scan of the list per row: on the Mac, WebKit, 10,000 tasks, Add 6–8 s → under 0.9 s; `perf:browser`'s `add` budget; N in a long view now focuses its row), I1 (a picker drawn before its lists load; a return meanwhile waits, D87), I2 (`--shown-top`). Speed: the Mac's WebKit matched the iPhone for P1 (8 s there, 6.4–8.8 s here); Chromium at 2× CPU throttling is the margin.

## Next

The owner's plan (2026-10-30): finish Phase 5's building, run the reviews and fix their findings; then the owner's week of daily use (the exit, `docs/phases.md`). In order:
0. **The rest of the owner's iPhone check** (`docs/reviews/2026-10-31-iphone-check.md`, each item's status line says where it stands): P2 (a partial fix on the local branch `p2-wip`, its review's findings in P2's status), P3 (the views screen: 1.2 s at its first show on the Mac's WebKit), P4 (a view opened by a tap: ~700 ms in the outline's query; by key ~100 ms: why?), P5 (a stale tap reaching the next screen), L3 with B-78 (the views screen and Help unsized for a finger: L3's status), T1.
5. **The scoped review's open findings** (`docs/reviews/2026-10-31-scoped-review.md`): R-296, R-300, R-301, R-302 minor, one batch, with B-78 (the iPad's fixed-size controls; chips plain under a finger, the owner's choice); R-297 decided (the four exceptions stand).
6. **The storage-pressure check** deferred from G3.
7. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings by ADR 170's severities; it closes R-204–R-211's status lines that are done (R-205, R-207, R-210 look so; R-209's tooltip part is done).
- **Evolu #756 is fixed** (8.24.1 out, we're on 8.23.2): upgrade by `infra/relay/README.md`, then measure the import again (B-52).
- **Proposed (rule 11):** a reviewer item for a scan of the list inside a per-row callback, and `perf:browser` cases for the views screen and a view opened by a tap (P1's scan, 896a017 on 2026-10-15, passed every review and budget: the fixture has ~20 tasks).
- **T1, proposed:** toasts 4 s on the phone (6 s on the desktop), held while touched; on the owner's yes, [UI-72] and `timing.ts`.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The iPhone, for this session's fixes** (when the owner chooses): `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app`; remove the installed app and add it again from Safari; check the top bar clear of the status bar, a task screen's chevron, adding a task in All tasks (~1 s), Quick find with the keyboard up.
- **T1** (above). **Touch on the iPad** (OQ-27): rows, buttons and fields a finger's size in the desktop layout, upright and sideways, the iPad mini too.

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28, B-29) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup records in the owner's Mycelium wiki (`vps-development-environment`, `cinnabar-sync-relay`).
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app, MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".
- **Upgrading Evolu:** `infra/relay/README.md`'s procedure (ADR 153), its idle check last (ADR 156); `deploy:web --relay` warns on a protocol mismatch; `npm run test:chaos` before and after.

Things to watch: `docs/archive/progress-2026-10.md`.
