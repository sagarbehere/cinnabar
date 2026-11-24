# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-24, the hundred-and-twenty-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D183); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** TestFlight build 2171 at 91ddab1 (ADR 230; every stage measured); web at b3316c2 (the owner deploys 91ddab1); the Mac app at 1d9a87d; the relay on Evolu 8.27.2. Not in TestFlight yet: ADR 208 decision 15, ADR 228. Next numbers: D185, B-198, R-536, OQ-35, ADR 232.
**Full runs:** 29c57d6's failed only on two snapshots it doesn't reach (B-197): settle B-197 first. Scoped review 4 due (perf:sweep passed on 2db9481); review 3's R-532–R-535 open, minor, one unit. **Remind the owner:** "Wake for network access" back on (set to Never for the Mac repro, 2026-11-24).
1. **Background wakes (ADR 208):** no wake in a day on 2026-11-23; keep collecting, then sync at once on a wake or push wakes (ADR 213) before the launch. **Remind the owner: the site's sidebar docs before it goes live.**
1x. **Slow unlocks, B-195, B-196, first:** ADR 224's amendment (accepted): WebKit's worker run loop after a sleep with a timer pending (bug 301665), frames named; the trigger unknown (the Mac repro hit once in four sleeps). Next: decision 3, the test workers (SQLite over a file pool, the pool alone, SQLite in memory, a worker behind a port), with ADR 231 (accepted: the wake as `callAsyncJavaScript`, a processing task, the time iOS gives logged), then the rest of *Next* (scoped review 4, 3a); one TestFlight build only after all of it (the owner, 2026-11-24).
1z. **ADR 225** (build 2102): the owner checks the morning summary on the iPhone and the Mac.
1w. **ADR 226 in TestFlight build 2118** (User Timing on every job and step; the web view inspectable from Safari, iOS 16.4+; `setInspectable` is in the binary): the owner records Safari → Develop → the iPhone → Cinnabar → Timelines through a slow unlock. Off at the launch (decision 4).
1y. **The filter language, after launch:** title-or-notes, tag hierarchy, grouping by tag, `parent:"X"`, Unicode case (ADR 227 decision 4).
1a. **ADR 215's comment rule: on, as a ratchet** (the owner, 2026-11-23: the amendment of that day): `eslint/cinnabar/history-reference` counted per file by `arch:check` from 3,809 references; no removal sweep, a reference goes when its comment is touched. Later, each its own choice: a scripted pass over pure decoration, the targeted pass (write paths, sync, the queue), the fresh read. The stash's "ADR 215 history-refs" entry is dropped (its detector committed; its tracked part was ADR 218 work in progress, all of it in HEAD; `git stash apply ef19181826` while git keeps it).
1b. **ADR 219 (the Mac app updates itself), accepted, with the owner at the Mac** (keys, notarization, the repository public first). **Needed before the website goes live:** its home page says every version keeps itself current, and its FAQ that the Mac app updates itself (the owner, 2026-11-23).
1d. **ADR 213 (push wakes), 214 (sealed reminders):** proposed, after the launch. ADR 217's two review notes go with its next change.
1f. **Before the launch:** *Diagnostics* off Settings, or reachable only from a hidden command (ADR 208 decision 13).
1e. **The website:** the owner sets up Cloudflare Email Routing for support@; at the launch: What's new's version and date, screenshots, download and App Store links; B-183 before the privacy page is final.
2. **At the Mac, the owner's:** the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3a. **The third user test's leftovers:** after ADR 228, ADR 212's amendment of 2026-11-23 (accepted): decision 15 (B-162, a fold is the copy's), 16 (B-177, B-172, the tint is the cursor's row), 17 (B-163, a grouping gone shows ungrouped), a unit each, spec first; then B-180, B-173, B-174; R-532–R-535 with the note of review 8 on d1cbba6 (task-options.test restores the trashed task and reads its [DATA-12] value).
4. **Phase 7** (ADR 207's *As built*): the owner's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`; B-158 to watch; then B-152.
- `format:check` needs `cargo`/`rustfmt` on the PATH wherever `verify:fast` runs: check the VPS.
- The Mac stays awake while a Claude Code session is open (user hooks, `~/.claude/scripts/awake.sh`; the owner, 2026-11-24): no bare `caffeinate`. A budget missed under load is the runner's to retry (ADR 217); an UNMEASURED one is measured again on a quiet machine.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app); the Mac app rebuilt at the Mac, its Save dialog ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
