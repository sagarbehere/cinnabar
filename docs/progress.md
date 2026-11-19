# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-18, the hundred-and-eighth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–5 | Done; Phase 5's exit recorded 2026-11-13 by the owner, its week of use merged into Phase 6's (`docs/status.json` = `{"phase": 6}`). |
| **6 — times of day, recurrence, notifications** | **Built and deployed** (ADR 200); its exit waits on the owner's week. Delivered unit by unit (ADR 202, `docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started; its first ADR, 207, accepted by the owner 2026-11-15. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D174); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**The architecture review of 2026-11-13** (`docs/reviews/2026-11-13-architecture-review.md`): 37 of 38 done (each Status line says so).
**Deployed:** web and TestFlight build 1879 at d410e9b, 2026-11-19 (swipes, background wakes, the export's toast); the Mac app e3a4820, 2026-11-15; the relay on Evolu 8.27.2. Next numbers: D174, B-160, R-493.
**Phase 6's exit, the agent's side:** met (`phase:exit` on e10d3ba, `test:chaos`, `perf:sweep`, the full run of the deployed code, e10d3ba). The owner, 2026-11-19, proposes ending the week a day early; the exit is recorded when the owner says so.
0. **The owner's week of repeats** from 2026-11-13 (2026-11-20 at the earliest); fix what the owner finds. Then `phase:exit` on the last commit, and the owner records the exit.
1. B-152: the Trash test's one FLAKY, keep its trace next time.
2. **Phase 7** (ADR 207, its *As built* has every unit's state): units 0, 1, 3, 4 and ADR 209 (a reinstall starts fresh) built, reviewed, pushed, Simulator-tested; not deployed before Phase 6's exit. Unit 2's pressure test dropped by ADR 211 (B-155 closed); unit 5's hand checks in `docs/runbooks.md`. ADR 208 accepted (2026-11-16); Q135's Keychain item built (177b085), checked on the iPad 2026-11-18 (an update kept the account). **The iPad** is on a year-long paid development profile (to 2027-11-18; ADR 207's *As built*); the double tap fixed (7550c82); the rest of the hand checks (`docs/runbooks.md`) and ADR 208's spike are next on it; a reload's white page once (B-158). **Full runs:** e10d3ba passed whole (2026-11-19, 8.7 min at load 2.5): the deployed d410e9b's code, docs only since; none owed. **ADR 211 built** (aab970d, 8cd01b6): the native `persist()` ask, the shell's mark (with the relay, the owner's amendment), the cleared-storage screen ([UI-111], seen on the Simulator after a real clearing, both variants; its buttons' taps still by hand, `docs/runbooks.md`), Help → Removing from this Mac ([UI-112]); its full run passed on 10b4d50 (2026-11-18, in parts: the first run's e2e step died at launch at load 25, writing nothing; the rerun passed it and all else but two perf budgets missed at load 131 under finzytrack's oracle scripts; `perf:browser` rerun alone at load 3.6 passed all 8). **On the iPad, the owner's:** the screen, keyboard and gesture checks (`docs/runbooks.md`), then Join with a second throwaway account (watch for B-158's white page), a reinstall last; the real account only after Phase 6's exit, an export first. Then ADR 208's spike, TestFlight to the iPhone (`npm run testflight`, the account's steps in the runbook), B-156, the scoped review due, B-152.
- **Each session, check the plugin's releases** (`gh release list -R Choochmeque/tauri-plugin-notifications`, crates.io, npm): #406 is fixed by PR #407 (merged 2026-11-15) but no release after 0.5.0-rc.16 has it yet; when one does, B-157. Watch Evolu #757 (B-102). **Phase 8**, the agent, after Phase 7 (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings and full runs (finzytrack's work loads the same Mac: a timing-only failure is rerun alone first).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **A week of daily use with repeats** (Phase 6's exit; Phase 5's week merged into it, 2026-11-13): the Mac, the browser and the iPhone, without data loss (2026-11-20 at the earliest); then the owner records the exit.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
