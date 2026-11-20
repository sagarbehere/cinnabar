# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-20, the hundred-and-tenth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D175); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**The architecture review of 2026-11-13** (`docs/reviews/2026-11-13-architecture-review.md`): 37 of 38 done (each Status line says so).
**Deployed:** web and TestFlight build 1879 at d410e9b, 2026-11-19 (native edge swipes D172, ADR 208's background wakes with the wake log [UI-113], the export's toast after the save [UI-91]); the Mac app e3a4820, 2026-11-15 (not rebuilt since: ADR 211, the Save dialog wait for it); the relay on Evolu 8.27.2. Since: ac1afb1 (the phone sheets' *Copy* toasts, [UI-88]) and ADR 212 (grouping by a choice property; the Mac app rebuilt in the same batch first, ADR 212's Sync impact), pushed, not deployed (the next batch, by the build rule in `docs/runbooks.md` → TestFlight). Next numbers: D175, B-175, R-500, OQ-32, ADR 213.
**Full runs:** 1fd13fc, 2026-11-20: its failures were load (26–44, finzytrack) and test timing, each rerun alone and passed or fixed (fdb7c3e); the code since (ADR 212's amendment (b), with its fixes) still needs one: owed before the session ends.
1. **ADR 208's wakes on the owner's iPhone** (the real account moved to the native app 2026-11-19 by Join from the web app): the first request accepted at 14:20; no wake yet after 4 h (a new install: iOS learns from use). Read *Background wakes* as the owner pastes it; the full test is a reminder added on another device arriving with the app in the background. If none after a day or two: Xcode's on-demand wake (`_simulateLaunchForTaskWithIdentifier`) on the iPad at the Mac, to see whether the web view runs while woken. Record each result in ADR 208's *As built*.
2. **At the Mac, the owner's:** rebuild and open the Mac app (ADR 211's mark and persist, the Save dialog [UI-91]: *Export* opens it, Downloads first); the cleared-storage screen's buttons tapped once on the Simulator (`docs/runbooks.md`).
3. **Small, with the next code change:** review note F1 of 4a6fc9f (`toast-host.ts`'s header lines 4–5 run past 120 columns: rewrap).
3a. **The scoped review of 2026-11-19**: R-493–R-498 done; R-499 goes with the rc.17 unit, which removes the patch it guards.
3b. **ADR 212's amendment** (OQ-31, accepted 2026-11-20 with A1–A7; its *As built* has each unit): built (a) (empty groups while dragging) and (b) (groups fold with counts and keys; the screen reader's headings); the bugs B-160, B-165–B-171 fixed (B-160 was real: an Enter typed ahead lost its task, fixed in the queue, ADR 053 amended, D174). **Next:** (c) the entry row showing the group's value (point 7); (d) points 8–11 (the preview grouped; the parent chip's tooltip; the groups' direction and "No value" place; the pill's *Group by…* menu), each a unit; then a third independent user test, as a user and for gaps. B-161–B-164, B-172–B-174 smaller (B-174 to look at on the iPhone).
4. **Phase 7** (ADR 207, its *As built* has every unit's state; ADR 208, 209, 211 built): what remains is the owner's week on the native apps (the phase's exit, Q125) and the hand checks in `docs/runbooks.md`; B-158 (a reload's white page once on the iPad) to watch. Then B-156, B-152 (the Trash test's FLAKY), and an unidentified unit test that failed once in `verify:fast` on 2026-11-19 and passed on rerun.
- **After 3b: the notifications plugin's 0.5.0-rc.17** (released 2026-11-19, on crates.io and npm) has both #407 (`pending()` lists earlier runs' notifications: B-157) and #420 (our #421, iOS release builds link: B-159). One unit: the crate and the JS package to rc.17 together; `vendor/` and `[patch.crates-io]` gone; `startRun`'s withdraw-all made a no-op once the new `pending()` is read (Cargo.toml's bump note); its behaviour change checked (a click reported only for a tap on the body, actions apart: ours have none); a release iOS build linked; reminders and a click by hand on the Mac and the iPhone. Watch Evolu #757 (B-102). **Phase 8**, the agent, after Phase 7 (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings and full runs (finzytrack's work loads the same Mac: a timing-only failure is rerun alone first).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app, by the copied text), then ADR 208's wakes over the next days (*Background wakes*; a reminder added elsewhere arriving with the app in the background); the Mac app rebuilt at the Mac, its Save dialog tried ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
