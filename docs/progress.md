# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". Rewrite it at the end of a session that changed the state; keep it under its budget (6 KB, `docs:check`). History is in `git log` and `docs/archive/progress-2026-10.md`.

_Last updated: 2026-11-02, the seventy-fifth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–4 | Done; Phase 4's exit recorded 2026-10-22 (`docs/status.json` = `{"phase": 5}`). |
| **5 — the iPhone** | **Started 2026-10-22.** Building done ([UI-91], [UI-27] built in the 73rd session; `phase:exit`'s spec part passes); the mid-phase review's ★ findings before the owner's week of daily use (the exit, `docs/phases.md`). |
| 6 — the Hermes agent · 7 — recurrence and notifications | Not started. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D102); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

**Done in the seventy-fifth session:** the owner's bar (2026-11-02: fix what is massively inefficient, not what is merely over 200 ms): **B-87** (*Move to…* on the phone 671 → under 126 ms: the lists of every task held raw), **R-342** (*Tags*, *Priority* on every task 450 → 40–67 ms: the held summary), **B-85**'s other steps (the Trash's walk quadratic on Evolu: *Delete* on every task 18 → 11 s, the rest Evolu's write, ~1 ms a row; **B-94** proposed: the sweep times only main-thread tasks); **D98** (eight workers: no faster in the full run, six kept); **R-346**, **R-331** (a far row chosen on the phone shown, even after its list was hidden; [UI-55]); **R-320**, **R-334** (**D99**: [DROP-08]'s blocking rules refused by core for every writer). Found: **B-95** (a burst typed as the row editor opens is reordered; D63's Enter). Full runs passed at b54ff70, e9012ce, 3e72133.

## Next

1. **The mid-phase review's rest** in its order of work: R-326, R-333 (the list's presses and lengths), R-323 (phone snapshots), R-325, R-336, R-337, R-338 (tooling), the minor ones (R-327, R-329, R-330, R-332, R-335, R-339, R-340, R-341) batched or to the backlog; then **B-88**; B-92 (WebKit: a long-press just after a completion opens no menu); B-93.
2. **B-95** (a real bug, [CMD-28]): the design it proposes changes D63, so a decision under the delegation first.
3. **B-94** (the owner's yes, 2026-11-02): `perf:sweep` also times each step from the pick to the queue's idle; its bar (the owner): 2 s at 10,000 tasks, the bulk writes over every task excused by name with Evolu's ~1 ms a row.
- **The owner's answers (2026-11-02):** Q113 (the agent's drop rules as words), Q117 (the Logbook's + stays hidden), Q118 (yes: R-324 before Phase 6), Q120 (`bench` retired), OQ-18 (after Phase 7), OQ-19 (no export reminder); the pasted join code built ([UI-23]).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **Deployed by the owner (2026-11-01):** the relay and the web app on Evolu 8.24.1.
- **Then the owner's week** (Phase 5's exit): on the iPhone, erase the example tasks and join the real account; the Mac app rebuilt on 8.24.1. The README's idle check (two devices idle 10 minutes, then an edit on each) once all run 8.24.1.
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
