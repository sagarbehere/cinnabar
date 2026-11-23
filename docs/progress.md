# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-23, the hundred-and-eighteenth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D183); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** web and TestFlight build 2102 at 4da75cd; the Mac app at b8fd550; the relay on Evolu 8.27.2. Next numbers: D183, B-193, R-528, OQ-35, ADR 228. Everything pushed is deployed but the Mac app.
**Full runs:** 89e8fd0's failed on Help's stale snapshots (re-recorded in a3ee788) and one FLAKY (B-192). **First next session:** a full run of the last commit (a3ee788 or later), then B-192 (the repeat test's undo, the third time at one step: likely a missed refresh), then the scoped review and `perf:sweep` that are due (`verify:commit` says so; range dd61b806..HEAD: ADR 225, 226, 227, [FILT-30], the Builder's fields).
1. **Background wakes (ADR 208, amended twice):** from 2026-11-22's clear to 2026-11-23 08:45 the log held no wake line: no wake in a day (no refusal; one ask pending). Keep collecting; then sync at once on a wake, or push wakes (ADR 213), before the launch. **Remind the owner: the site's sidebar docs (686fba6) before it goes live.**
1x. **Slow unlocks (ADR 223, amended):** build 2090 names everything a slow job waits on (database, this device's values, each iOS call, the time hidden) and each changed plan. The owner sends *Diagnostics* after the next slow unlock; then decide ADR 224 (proposed: the OS's calls out of the queue). B-189 (a test-store hang with a notifier after hiding: product or test?) first if the lines point at the queue.
1z. **ADR 225 built** (build 2102): the owner checks the next morning's summary on the iPhone and the Mac.
1w. **ADR 226 built, not yet in a TestFlight build** (User Timing on every job and step; R-524's one recorder; the web view inspectable from Safari, iOS 16.4+): the next build (after the full run) lets the owner record Safari → Develop → the iPhone → Cinnabar → Timelines through a slow unlock; check then that `--features inspectable` reached the build (the Develop menu lists the app). Off at the launch (decision 4).
1v. **The website:** f013333 (no Board/Calendar promised) is committed in `~/experiments/cinnabar-website`, not pushed (the owner's to push); retake the view editor's screenshot at the launch.
1y. **The filter language before launch: done** (ADR 227 the case rule, ASCII now and Unicode later, the owner; [FILT-30] other apps' words and "did you mean", D182; the Builder offers every built-in; the review's spec/Help disagreements). After launch: title-or-notes, tag hierarchy, grouping by tag, `parent:"X"`, Unicode case (ADR 227 decision 4).
1a. **ADR 215's comment rule:** its detector and ESLint rule are parked in `git stash` ("ADR 215 history-refs, parked during ADR 218"): pop, wire into `eslint.arch.config.js` in the same unit as the removal pass (about 3,000 references; write in a comment's only reason), then the targeted pass (write paths, sync, the queue), then the fresh read. Next after the full run, B-192 and the scoped review (the filter work is done).
1b. **ADR 219 (the Mac app updates itself), accepted, after ADR 215, with the owner at the Mac** (keys, notarization, the repository public first).
1d. **ADR 213 (push wakes), 214 (sealed reminders):** proposed, after the launch. ADR 217's two review notes go with its next change.
1f. **Before the launch:** *Diagnostics* off Settings, or reachable only from a hidden command (ADR 208 decision 13).
1e. **The website:** the owner sets up Cloudflare Email Routing for support@; at the launch: What's new's version and date, screenshots, download and App Store links; B-183 before the privacy page is final.
2. **At the Mac, the owner's:** the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3a. **ADR 212** left from the third user test: B-177, B-178's second half, B-179, B-180; smaller B-161–B-164, B-172–B-174.
4. **Phase 7** (ADR 207's *As built*): the owner's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`; B-158 to watch; then B-152.
- `format:check` needs `cargo`/`rustfmt` on the PATH wherever `verify:fast` runs: check the VPS.
- `caffeinate -dims` at a start. A budget missed under load is the runner's to retry (ADR 217); an UNMEASURED one is measured again on a quiet machine.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app); the Mac app rebuilt at the Mac, its Save dialog ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
