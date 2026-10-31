# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-10-31, the sixty-sixth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** The spec pass, the shell, the sizes, sheets, Settings as screens, quick add, menus, the selection mode, swipes, the lifecycle and touch on the iPad are built (history: `git log`, `docs/archive/progress-2026-10.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D88); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the sixty-sixth session** (the iPhone check; each to confirm on the iPhone): L1 (a solid status bar, D86: re-add the app), L2 (a drawn "‹"), P1 (a scan of the list per row: Add 6–8 s → under 0.9 s on the Mac's WebKit; `perf:browser`'s `add` budget), I1 (a picker drawn before its lists load, D87), I2 (`--shown-top`), P2 (`windowPainted`: a view or task painted as open before the screen over it), T1 (toasts 3 s on the phone). Also: ad blockers hid the QR code (`ad-` classes). Speed: Mac WebKit ≈ iPhone; Chromium 2× throttled as margin.

## Next

The owner's plan (2026-10-30): finish Phase 5's building, run the reviews and fix their findings; then the owner's week of daily use (the exit, `docs/phases.md`). In order:
0. **The rest of the owner's iPhone check** (`docs/reviews/2026-10-31-iphone-check.md`, its status lines): L3 with B-78: work in progress on the Mac's local branch `l3-wip` (08f9fc6, its message lists what's left): run its tests, B-78's chips, review. Then P3 (the views screen: 1.2 s at first show, Mac WebKit), P4 (a tapped view: ~700 ms in the outline's query, ~100 ms by key: why?), P5 (a stale tap on the next screen).
5. **The scoped review's open findings** (`docs/reviews/2026-10-31-scoped-review.md`): R-296, R-300, R-301, R-302 minor, one batch, with B-78 (the iPad's fixed-size controls; chips plain under a finger, the owner's choice); R-297 decided (the four exceptions stand).
6. **The storage-pressure check** deferred from G3.
7. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings by ADR 170's severities; it closes R-204–R-211's status lines that are done (R-205, R-207, R-210 look so; R-209's tooltip part is done).
- **Sync status, found by the owner (2026-10-31):** an Oct 22 Mac app stopped syncing for 3 days under a green dot until restarted (a dead connection taken for open, B-76); "Synced 50m ago" counts from the last full round (`completeAt`), not the last exchange (`lastSentAt`/`lastReceivedAt`). Detect a dead connection (wake, shown, online), rebuild it, no green while changes wait unanswered; a heartbeat request to Evolu (draft to the owner first). Proposed, waiting: a pasted join code splits into phrase and relay ([UI-23]).
- **Evolu #756 is fixed** (8.24.1 out; its API changed: prepared statements, an XChaCha dependency): upgrade by `infra/relay/README.md` (its idle check last; `test:chaos` before and after), then measure the import again (B-52).
- **Proposed (rule 11):** a reviewer item for a list scan inside a per-row callback; `perf:browser` cases for P3, P4.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The iPhone, for this session's fixes**: `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app`; remove the installed app and add it again from Safari; check the top bar clear of the status bar, a task screen's chevron, adding a task in All tasks (~1 s), Quick find with the keyboard up.
- **Touch on the iPad** (OQ-27): rows, buttons and fields a finger's size in the desktop layout, upright and sideways, the iPad mini too.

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
