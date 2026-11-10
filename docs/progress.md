# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-10, the ninety-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building, reviews and every check by hand done (the last, 2026-11-04). **The owner's rolling week of daily use** (started 2026-11-04; any 7 days in a row across builds, ADR 202) is the exit (`docs/phases.md`). |
| **6 — times of day, recurrence, notifications** | **Building** (ADR 200; its storage, section E, accepted 2026-11-08). Unit 1 done (1a–1c). **Delivered unit by unit** (ADR 202): each unit deploys to the owner's devices once reviewed and a full run passed (`docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started (ADR 199; first: Xcode vs the standing decision). |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D131); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the ninety-second session** (1ea3b9b..HEAD, pushed): **unit 5, the repeat phrases** ([CMD-59], [DATA-52]; D126–D130; 704ac70, 20ceaab, 20e56fa); **the engine spike** (decision 35: our own, code in `docs/archive/`); **unit 6, the one writer of completions** ([DATA-58]; D131; 1f287bd, 6cc9e92 after review F1–F4, no change in behaviour; full run 8.1 min, passed). Load from another project (up to 49) failed `perf:browser` and timed out a relay test and [FILT-13]'s property once each; all passed alone.

## Next

1. **Build Phase 6** (ADR 200's "Build order"; read ADR 200 whole first). Units 1–4 deployed (the deploy log below); units 5 and 6 built. **Next: unit 7a**, the advance (`completionPlan`, the copy and its id, revival, `repeat_done`; the spike's engine); full run after. With the next touch, review 5's notes on 6cc9e92: N1 (the caller list's status form sees only `tx.`, and should name import and undo), N2 (`withoutComments` and regex literals).
   Also: import's recurrence checks with unit 7; the visual tolerance (0.2 %) let 2e-1's Settings boxes pass unseen; the editor's Layout section has no snapshot.
2. **The next scoped review** after 6 product commits since a8678d1 (5 so far).
3. **During the owner's week:** fix what the owner finds (deploy fixes as usual); watch **Evolu #777** (B-102).
4. **Phase 8, the agent, after Phase 7** (ADR 196): its plan is in `git show 346ca73:docs/progress.md`.
- `caffeinate -dims` in the background at a session's start. B-106 is a watch item for the owner's week. Timings swing when another session loads the Mac: check `uptime` first.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Deploy log (ADR 202)

- 2026-11-08: Phase 6's unit 1 and B-121, deployed by the owner from 7216a03 (product code of c73da0e, full run passed): web app, Mac app, iPhone.
- 2026-11-09: Phase 6's unit 2 (ADR 201's date chips, ADR 203's "Times first"), deployed by the owner from 8869b34 (full run passed): web app, Mac app, iPhone; *Times first* ticked in Today's editor (D115).
- By 2026-11-10: Phase 6's unit 3 (`now` in filters, the minute's re-query; D119–D121, R-401–R-405), deployed by the owner from 7790aeb (full run passed): web app, Mac app, iPhone.
- 2026-11-10: Phase 6's unit 4 (date property times, [PROP-27]; D122–D125), deployed by the owner from the product code of e674526 (full run passed): web app, Mac app, iPhone.

## Waiting on the owner

- **The week** (Phase 5's exit, started 2026-11-04): on the iPhone, erase the example tasks and *Join* the real account; daily use on the Mac, the browser and the iPhone, without data loss; the README's idle check (two devices idle 10 minutes, then an edit on each). Then record the exit (`npm run phase:exit`, `docs/status.json`).
- **Everything else by hand is done** (2026-11-04; the list: `git log` of 2cf6fe3, 0754a4f). B-119 left by the owner.

## Also due

- **Small backlog items** (B-10, B-17's words, B-21, B-22, B-23, B-28) when their code is touched.

## Resuming on a machine

- **Start:** `git pull`; read `CLAUDE.md`, this file, `docs/architecture.md`, `docs/lessons.md`; `npm run test:report`.
- **The Mac** (`~/experiments/cinnabar`): builds the app (`cd apps/app && APPLE_SIGNING_IDENTITY='Cinnabar Local Signing' PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app`, ADR 154), runs the visual snapshots and `npm run test:chaos`.
- **The VPS** (`~/cinnabar`, user `dev`; admin as `sagar` over the tailnet, `ssh sagar@100.80.38.113`, whose `sudo` needs the owner's password): Node from nvm; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`; `CINNABAR_DEV_HOSTS=.ts.net` in `dev`'s profile, so `npm run dev` answers the iPad over the tailnet (R-189). Setup: the owner's Mycelium wiki.
- **Remote:** `origin` = `git@github.com:sagarbehere/cinnabar.git`, both machines on `main`.
- **The owner's relay** admits the owner's account (owner id `m8uGUnw70HublRzygQ7dhw`). Others: add their owner ids to `CINNABAR_RELAY_OWNERS` (`docs/runbooks.md`).
- **The web app:** deployed by the owner from the Mac (`docs/runbooks.md`; `infra/web/README.md`).
- **Standing decisions:** npm, TypeScript 7; no Xcode or Docker Desktop; the iPhone as a PWA; CI manual (ADR 155); AGPL for the app with an App Store exception (ADR 197), MIT for `packages/filter`; leave `~/experiments/finzytrack` alone; say task / subtask / parent / branch, never "project".

Things to watch: `docs/archive/progress-2026-10.md`.
