# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-15, the hundred-and-fifth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–5 | Done; Phase 5's exit recorded 2026-11-13 by the owner, its week of use merged into Phase 6's (`docs/status.json` = `{"phase": 6}`). |
| **6 — times of day, recurrence, notifications** | **Built and deployed** (ADR 200); its exit waits on the owner's week. Delivered unit by unit (ADR 202, `docs/runbooks.md`). |
| 7 — a native iOS and iPadOS build | Not started; its first ADR, 207, accepted by the owner 2026-11-15. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D165); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**The architecture review of 2026-11-13** (`docs/reviews/2026-11-13-architecture-review.md`): 37 of 38 done (each Status line says so).
**Deployed:** e3a4820, 2026-11-15 (web, Mac app, by the owner; the relay on Evolu 8.27.2). Next numbers: D165, B-156, R-493.
**Phase 6's exit, the agent's side:** met (`phase:exit`, `test:chaos`, `perf:sweep`, the full run of the deployed commit).
0. **The owner's week of repeats** from 2026-11-13 (2026-11-20 at the earliest); fix what the owner finds. Then `phase:exit` on the last commit, and the owner records the exit.
1. **The scoped review of 2026-11-14:** all ten findings (R-477–R-486) and its notes done, reviewed and pushed; the full run of 112d390 passed (2026-11-15). ADR 170 amended (the owner): a report's own fix-up doesn't count toward the next scoped review (1 product commit since 4f9318d8). B-152: the Trash test's one FLAKY, keep its trace next time.
2. **Phase 7: ADR 207, accepted (the owner, 2026-11-15)** (`docs/adr/207-phase-7-a-universal-ios-app-on-a-free-apple-id-first.md`): the owner's answers to Q125–Q132 (2026-11-13; re-asked for the free Apple ID 2026-11-14: the exit is a week on the iPhone and the iPad, so TestFlight before it; the spike on the iPad, its "week away" on the first TestFlight build; `ITSAppUsesNonExemptEncryption` in the first build), and its units 0–6 and their order, `gen/apple` committed, the build number from the commit count, the team id from `APPLE_DEVELOPMENT_TEAM` (to confirm in unit 1), the minimum iOS from the spike. Units 0 (R-443's host description; its full run passed, ba2d540) and 1 (the shell builds for iOS and runs in the Simulator; the team id from `APPLE_DEVELOPMENT_TEAM` confirmed; ADR 207's *As built*) done and pushed; neither deployed before Phase 6's exit. **Unit 2, the storage spike on the owner's iPad:** installed (free Apple ID, Developer Mode on the iPad; the runbook's iOS lines), unsynced by the owner's choice; the import, a force-quit, a reboot and an update passed (ADR 207's *As built*). Storage pressure and background refresh deferred by the owner (B-155, before the exit); a reminder's click on a killed app comes with unit 3's build. The free install stops opening on 2026-11-22: reinstall it from the Mac (the runbook). **Unit 3, reminders on iOS:** built, Simulator-smoke-tested; its tries on the iPad wait for the owner's return (the iPad on the cable; ADR 207's *As built* lists them). **ADR 208 proposed** (background refresh on iOS; Q133–Q135), waiting on the owner. The owner may enrol in the paid programme from the iPad while travelling (TestFlight installs over the air); until they say so, carry on as not enrolled. Unit 4 (the Keychain, the scanner) built and Simulator-tested likewise. The owner's enrolment in the paid programme is pending (2026-11-15). The scoped review of 2026-11-15 (`docs/reviews/2026-11-15-scoped-review.md`, R-487–R-492; the full run of 54f1751 and `perf:sweep` passed) to work through; B-22 now matters on iOS: a reinstall keeps the phrase but loses the relay, so the account never syncs back; **ADR 209 proposed**: a reinstall starts as a fresh install (the owner's choice, 2026-11-15); Q136 (the Mac too?) open, then it is accepted and built before TestFlight. Then unit 5 (safe areas, keyboard, back swipe) in the Simulator; B-154 before TestFlight. The native app on a throwaway account; **never Developer Mode on the iPhone**. B-143 at a build of the Mac app (not launched by the agent: a debug build shares the installed app's data).
- Watch the plugin's #406 and Evolu #757 (B-102). **Phase 8**, the agent, after Phase 7 (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings and full runs (finzytrack's work loads the same Mac: a timing-only failure is rerun alone first).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **A week of daily use with repeats** (Phase 6's exit; Phase 5's week merged into it, 2026-11-13): the Mac, the browser and the iPhone, without data loss (2026-11-20 at the earliest); then the owner records the exit.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
