# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-16, the hundred-and-sixth session's end._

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
1. B-152: the Trash test's one FLAKY, keep its trace next time.
2. **Phase 7** (ADR 207, its *As built* has every unit's state): units 0, 1, 3, 4 and ADR 209 (a reinstall starts fresh) built, reviewed, pushed, Simulator-tested; not deployed before Phase 6's exit. **First next session: `npm run verify:commit` of 93ef134 at a low load** (two runs failed only on unit tests timing out at 5 s under load 19–24; all pass alone). Unit 2's last step deferred (B-155); unit 5's hand checks in `docs/runbooks.md`. ADR 208 accepted (2026-11-16). **Next unit: Q135's Keychain item** (readable after first unlock, not limited to this device): `keyring` 3.6.3 sets no accessibility; `security-framework` 3.7.0 (in the registry) has `set_generic_password_options` with `PasswordOptions`; an existing item (stored readable only while unlocked) is rewritten at its next read; Simulator-tested; macOS keeps its own default. ADR 208's spike waits for the iPad. OQ-29 resolved, its words built (24d1bb0). **Waiting on the owner:** the iPad tries when home (the free install stops opening 2026-11-22), the paid programme's enrolment (pending since 2026-11-15; until it's confirmed, carry on as not enrolled). Then B-154 and unit 6 (TestFlight). The native app on a throwaway account; **never Developer Mode on the iPhone**. B-143 at a Mac build (a debug build shares the installed app's data: not launched by the agent).
- Watch the plugin's #406 and Evolu #757 (B-102). **Phase 8**, the agent, after Phase 7 (ADR 196; B-141, B-142).
- `caffeinate -dims` at a start; `uptime` before timings and full runs (finzytrack's work loads the same Mac: a timing-only failure is rerun alone first).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **A week of daily use with repeats** (Phase 6's exit; Phase 5's week merged into it, 2026-11-13): the Mac, the browser and the iPhone, without data loss (2026-11-20 at the earliest); then the owner records the exit.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
