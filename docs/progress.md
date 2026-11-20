# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-20, the hundred-and-eleventh session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D176); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**The architecture review of 2026-11-13** (`docs/reviews/2026-11-13-architecture-review.md`): 37 of 38 done (each Status line says so).
**Deployed:** web and TestFlight build 1879 at d410e9b, 2026-11-19 (native edge swipes D172, ADR 208's background wakes with the wake log [UI-113], the export's toast after the save [UI-91]); the Mac app e3a4820, 2026-11-15 (not rebuilt since: ADR 211, the Save dialog wait for it); the relay on Evolu 8.27.2. Since: ac1afb1 (the phone sheets' *Copy* toasts, [UI-88]) and ADR 212 (grouping by a choice property; the Mac app rebuilt in the same batch first, ADR 212's Sync impact), pushed, not deployed (the next batch, by the build rule in `docs/runbooks.md` → TestFlight). Next numbers: D176, B-181, R-500, OQ-33, ADR 213.
**Full runs:** 795e639 (ADR 212's amendment, rc.17, the third user test's fix) passed, 2026-11-20, 9.8 min. None owed.
1. **ADR 208's wakes on the owner's iPhone** (the real account moved to the native app 2026-11-19 by Join from the web app): the first request accepted at 14:20; no wake yet after 4 h (a new install: iOS learns from use). Read *Background wakes* as the owner pastes it; the full test is a reminder added on another device arriving with the app in the background. If none after a day or two: Xcode's on-demand wake (`_simulateLaunchForTaskWithIdentifier`) on the iPad at the Mac, to see whether the web view runs while woken. Record each result in ADR 208's *As built*.
2. **At the Mac, the owner's:** rebuild and open the Mac app (ADR 211's mark and persist, the Save dialog [UI-91]: *Export* opens it, Downloads first); the cleared-storage screen's buttons tapped once on the Simulator (`docs/runbooks.md`).
3. **Small, with the next code change:** review note F1 of 4a6fc9f (`toast-host.ts`'s header lines 4–5 run past 120 columns: rewrap).
3a. **The scoped review of 2026-11-19**: R-493–R-498 done; R-499 goes with the rc.17 unit, which removes the patch it guards.
3b. **ADR 212's amendment**: all built and pushed (points 7–11, D175). The third independent user test done: two options alike fixed (47fc8b8, 859c973); the rest B-175–B-180, and **OQ-32** (a keyboard unfold of one group; a drop on another group's rows in a sorted view; the preview's headings) put to the owner. B-161–B-164, B-172–B-174 smaller.
3c. **The scoped review of 2026-11-20** (`docs/reviews/2026-11-20-scoped-review.md`, up to ed11486c, its sweep passed): R-500–R-510 open, 4 debt (R-500 the drop's inheritance by hand, a third copy: a property test against `tasks_v`; R-501 the entry row's shown value apart from its write, wrong under a view's add rule on the property; R-502 "an option gone" in five places; R-503 the group heading's type split) and 7 minor; R-501's and R-507's questions to the owner. Do them next, debt first, a unit each; minor ones batched (ADR 170).
4. **Phase 7** (ADR 207, its *As built* has every unit's state; ADR 208, 209, 211 built): what remains is the owner's week on the native apps (the phase's exit, Q125) and the hand checks in `docs/runbooks.md`; B-158 (a reload's white page once on the iPad) to watch. Then B-156, B-152 (the Trash test's FLAKY), and an unidentified unit test that failed once in `verify:fast` on 2026-11-19 and passed on rerun.
- **The notifications plugin's 0.5.0-rc.17** is in (51bc871 and its review fixes; ADR 200's note): a release iOS build links and the Mac app is built at 795e639 (2026-11-20, `apps/app/src-tauri/target/debug/bundle/macos/Cinnabar.app`, not yet opened); still owed before the next batch is deployed: and by hand on the Mac and the iPhone a reminder scheduled, the app quit and opened again (nothing handed over twice), then fired and clicked. Watch Evolu #757 (B-102). **Phase 8**, the agent, after Phase 7 (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings and full runs (finzytrack's work loads the same Mac: a timing-only failure is rerun alone first).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app, by the copied text), then ADR 208's wakes over the next days (*Background wakes*; a reminder added elsewhere arriving with the app in the background); the Mac app rebuilt at the Mac, its Save dialog tried ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
