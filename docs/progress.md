# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-01, the sixty-ninth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Its building is done but the slow-work checks; the reviews' findings, the storage-pressure check and the mid-phase review remain; then the owner's week of daily use (the exit, `docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D91); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the sixty-ninth session:** the full run in parallel (720 → 468–514 s: the quick checks side by side, ESLint on cores − 4 threads, e2e at 6 workers on the built app beside the unit tests, Evolu and the snapshots, the speed tests alone last; 10 workers starved WebKit, 8 ran clean once under heavy outside load: repeat when the Mac is quiet); F1, the wrong list's flash ([UI-95]); Evolu 8.24.1 (the Node replica on @evolu/nodejs's driver; import 15.1 → 8.9 s Chromium, 7.0 → 4.4 s WebKit); the full run passed on 497f23d.

## Next

1. **The scoped review's findings** (`docs/reviews/2026-11-01-scoped-review.md`, up to 497f23d): R-311–R-315, all minor (two more Inbox tests checking a 0.7 s countdown, and one that passes either way; the Evolu timeout raised for all, not the one test; [UI-95]'s view half untested, a story; the full run's step runner untested in its entry point; a stale "to be confirmed"), one batch, with the earlier ones: R-303 (debt, a unit: "what is shown" read two ways, the completion list can rise under the status bar), then R-304–R-310 with R-296, R-300–R-302 in one batch (`docs/reviews/2026-10-31-scoped-review-2.md`, `…-scoped-review.md`). R-304's signature and R-306's one scheduler: yes (the owner, 2026-10-31).
2. **The slow-work checks** (accepted by the owner, 2026-10-31; ADR first, accepted in conversation for the four points, the numbers by delegation): a reviewer item for a list scan in a per-row loop; ceilings on rows drawn and queries per action in the e2e tests; 1,000 vs 10,000 in `test:perf`; a separate `perf:sweep` (every command at 10,000, Chromium 4×, both layouts, fails on a main-thread task over ~200 ms) with each scoped review, before a device deploy, after a risky unit; `test:report` says when due.
3. **The storage-pressure check** (`docs/phases.md`): (1) passed; (2) with the owner; (3) its automated test.
4. **The mid-Phase 5 whole-repo review** (`docs/reviews/prompt.md`, as at an exit; the owner, 2026-10-26), then its findings; it closes R-204–R-211's done status lines.
- **Proposed, waiting:** a pasted join code splits into phrase and relay ([UI-23]).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The relay to Evolu 8.24.1**, from the Mac (the protocol is unchanged, so the order doesn't matter): `rsync -a --delete --exclude /node --exclude /app infra/relay/ sagar@100.80.38.113:cinnabar-relay/`, `ssh sagar@100.80.38.113 'bash ~/cinnabar-relay/stage.sh'`, `ssh -t sagar@100.80.38.113 'sudo bash ~/cinnabar-relay/install.sh'`; then `curl -s https://sync.cinnabar.app/version` says `"evolu":"8.24.1"`.
- **The web app:** `npm run deploy:web -- --project cinnabar --relay wss://sync.cinnabar.app`.
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account; the Mac app rebuilt on 8.24.1. The README's idle check (two devices idle 10 minutes, then an edit on each) once all run 8.24.1.
- **The iPhone:** F1 at 10,000 tasks ([UI-95]); the iPad (Safari): K1, W1, W2, W3 and the finger sizes; auto-protect ([UI-40]); the slider (I3) (`docs/reviews/2026-10-31-iphone-check.md`).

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
