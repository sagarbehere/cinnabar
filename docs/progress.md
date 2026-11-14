# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-14, the hundred-and-fourth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–5 | Done; Phase 5's exit recorded 2026-11-13 by the owner, its week of use merged into Phase 6's (`docs/status.json` = `{"phase": 6}`). |
| **6 — times of day, recurrence, notifications** | **Built and deployed** (ADR 200); its exit waits on the owner's week. Delivered unit by unit (ADR 202, `docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started (ADR 199). Xcode installed; the owner (2026-11-14): a free Apple ID first (7-day installs), the $99 program and TestFlight once it works. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D163); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**The architecture review of 2026-11-13** (`docs/reviews/2026-11-13-architecture-review.md`): 36 of 38 done (each Status line says so).
**Deployed:** 2daa98d, 2026-11-14 (web, Mac app; the relay on Evolu 8.27.2). Next numbers: D163, B-152.
**Phase 6's exit, the agent's side:** met (`phase:exit`, `test:chaos`, `perf:sweep`, the full run of the deployed commit).
0. **The owner's week of repeats** from 2026-11-13 (2026-11-20 at the earliest); fix what the owner finds. Then `phase:exit` on the last commit, and the owner records the exit.
1. **The scoped review of 2026-11-14** (`docs/reviews/2026-11-14-scoped-review.md`, `perf:sweep` passed): R-479, R-480, R-485, R-486 done and pushed; **left:** R-477 (debt: core's `formatDate` parameter at six entry points, ADR 061's condition met), R-478, R-481–R-484 (minor: group them by file or theme). Also its notes: [UI-85] says nothing of a tap in Select's paint wait (review-8 F1 of 2daa98d); two tests write the selection bar's locator by hand (use `selectionBar`); `no-floating-promises` has three exceptions (§7: consider a never-rejecting `enqueue` type).
2. **Phase 7's first ADR** (R-443, the readiness list, Q125–Q132), beside the owner's week: the native app on a throwaway account until the exit; shared-code changes reviewed but not deployed until then. The owner: a free Apple ID (Xcode signed in) on the iOS Simulator and the 13" iPad Pro only, **never Developer Mode on the iPhone** (banking apps); the $99 program and TestFlight for the iPhone once it works. One universal build for iPhone and iPad. B-143 at a build of the Mac app. **Q125–Q132 re-asked for the free Apple ID (the owner, 2026-11-14, in conversation):** the exit stays a week on the iPhone and the iPad, so TestFlight (the $99 program) comes before it; the spike (Q127) runs on the iPad now (force-quit, reboot, reinstall over, storage pressure), its "week away" on the first TestFlight build (a free install stops opening after 7 days); `ITSAppUsesNonExemptEncryption` set in the first build (Q131); Q126, Q128–Q130, Q132 as answered 2026-11-13.
- Watch the plugin's #406 and Evolu #757 (B-102). **Phase 8**, the agent, after Phase 7 (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **A week of daily use with repeats** (Phase 6's exit; Phase 5's week merged into it, 2026-11-13): the Mac, the browser and the iPhone, without data loss (2026-11-20 at the earliest); then the owner records the exit.
- **OQ-28:** do [UI-100]'s and [UI-108]'s own 200 ms stay, or move to about twice what is measured?

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
