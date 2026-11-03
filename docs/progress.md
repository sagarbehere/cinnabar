# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-03, the seventy-eighth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building done; the reviews' findings done but R-324 (Phase 6); the owner's week of daily use is the exit (`docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D102); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the seventy-eighth session** (`git log`): **B-97** (every px length a token; D102: a story's frame outside the rule); **B-102** (a bulk write's time is Evolu's worker in the browser, half of it its per-change time row: D92; questions for Evolu drafted); **B-98** (Clear on 10,000: 58 s to 5.4 s; a task unchanged isn't signed), **B-99** (Move to… a view: 527 s to 13 s), **B-103** (Move to… a task: 38 s to 1.3 s at 2,000), each with 3-vs-200 query tests; **B-100** (Evolu 8.26.0, ADR 189: Evolu replaces a dead connection; the app checks only when shown, the owner's choice; a relay Evolu refuses isn't taken). Full run passed at d6bbadb (B-100 and its review fixes, pushed).

## Next

1. **B-106** (the sleep test's *Working…* for 30+ s in the Mac app after a wake): with the owner's console capture; before the #768 comment.
2. **B-105** (the owner asked): `npm run deploy:relay`, one command for a relay update.
3. **The scoped review** (due: 9+ product commits since 9a517a9) with `npm run perf:sweep` alone first (`docs/reviews/prompt.md`, ADR 170); then its findings.
4. **B-104** (Indent, Outdent, a drop on the top level, one task at a time): measure first.
5. **Phase 6's start:** R-324 (Q118), Q113's words to core, B-19.
- `caffeinate -dims` in the background at a session's start (stop it for a sleep test).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **Deploy Evolu 8.26.0** (pushed, full run passed at d6bbadb): the relay on the VPS and the web app, either order (the same protocol, 1); rebuild the Mac app. Then the **sleep test** (ADR 189): the Mac asleep a few minutes, on the same Wi-Fi and once changing networks; the dot leaves *Synced* and syncs again within about 30 s (Evolu's console at debug level logs `transportReplaced` and its rule). If not, ADR 185's check comes back.
- **Then post to Evolu** (`docs/reviews/2026-11-03-evolu-768-and-heartbeat.md`): the heartbeat-time issue first, then the #768 comment with the sleep results; and, with the owner's yes, the bulk-write question (`docs/reviews/2026-11-03-b102-evolu-question.md`).
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account. The README's idle check (two devices idle 10 minutes, then an edit on each).
- **The storage-pressure check's (2)** (`docs/phases.md`): on the iPhone with sync on, one edit online and one in airplane mode, the app deleted and added again, *Join*: all back but the airplane-mode edit. (1) and (3) are done.
- **The iPhone:** F1 and the slider (I3) confirmed (2026-11-01); left: the iPad (Safari): K1 and W2 confirmed (2026-11-01), W1 to confirm again (1100px, 72nd session), W3 and the finger sizes; D96's choices on the iPad held in the hand (does a double tap open a task? is a swipe missed? *Select*, the bar in the list's column and *Done* in the header; does the + alone raise the keyboard?) and with a trackpad attached (does the app take it as a mouse, as `arrangement.ts` says, or keep the finger's meanings, as [UI-96] says?); *Export* opening the share sheet on the real account ([UI-91], phases.md); ADR 187 (the + on the iPad, the made task shown on the iPhone) and ADR 188 (⇧← ⇧→, the "⋯"); auto-protect ([UI-40]) (`docs/reviews/2026-10-31-iphone-check.md`).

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
