# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-22, the hundred-and-thirteenth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D176); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** web and TestFlight 1879 at d410e9b (2026-11-19); the Mac app e3a4820 (2026-11-15); the relay on Evolu 8.27.2. Pushed since, not deployed: ADR 212, ADR 216 (a decision takes a task out of the Inbox for good; do date and Someday exclude each other; the website's *The Inbox and Someday* page), ADR 215's units 1–7 (Prettier and rustfmt, the check on), the wake log's measured lines ([UI-113]). Next numbers: D176, B-182, R-516, OQ-35, ADR 217.
**Full runs:** 625a969 passed, 2026-11-22, 9.3 min, snapshots strict (two stale baselines re-recorded first). Its SLOWER lines on the four [UI-17] countdown tests (inbox.spec.ts:84, :180) are false: they wait out the countdown by design (9–15 s in every run since acd753d); `test:report`'s "usually 2.5 s" is wrong, a report bug to look at. None owed.
1. **ADR 215's second half:** decisions 4–6 (the comment rule as a lint rule, the mechanical removal of review/backlog numbers, then the prose per package), 7 (a fresh agent's read again). Its *As built* has units 1–7. Note N1 of 9b6fc7a: a `setTimeout` whose block callback ends `},` with the delay after (no instance): a backlog line.
1a. **ADR 208's wakes:** two in about three days, the second cut short (*As built*). The log now says how long after the wake the app took it and whether it had to load, and what sync was doing at 20 s: with the next TestFlight build. Record each log the owner pastes.
1b. **ADR 213 (push wakes) and 214 (sealed reminders):** proposed, the owner to choose; 213's gate is the wake log's week.
1c. **The Mac app for the owner's wife:** his Developer ID certificate is in his login keychain; a signed, notarized `.dmg` only when he says development pauses.
2. **At the Mac, the owner's:** rebuild and open the Mac app (ADR 211, the Save dialog [UI-91]); the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3. **Small, with the next code change:** `toast-host.ts`'s header lines 4–5 past 120 columns (rewrap); `syncAtBudget`'s doc comment still names its removed `since` (review F3 of b763502); the template-whitespace guard would flag a line break between a `v-if` element and its `v-else` in text (F2, no instance).
3a. **ADR 212** left from the third user test: B-177, B-178's second half, B-179, B-180; smaller B-161–B-164, B-172–B-174.
4. **Phase 7** (ADR 207's *As built*): the owner's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`; B-158 to watch; then B-156, B-152.
- `format:check` needs `cargo`/`rustfmt` on the PATH wherever `verify:fast` runs: check the VPS.
- **The scoped review (ADR 170) is due** (6 product commits since 2026-11-21's, up to 9c2a53c): `npm run perf:sweep` alone first, then `docs/reviews/prompt.md`'s *Scoped review*.
- `caffeinate -dims` at a start; `uptime` before timings and full runs (a timing-only failure is rerun alone first).

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app, by the copied text), then ADR 208's wakes over the next days (*Background wakes*; a reminder added elsewhere arriving with the app in the background); the Mac app rebuilt at the Mac, its Save dialog tried ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
