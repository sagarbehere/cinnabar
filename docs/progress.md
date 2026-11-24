# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-24, the hundred-and-twenty-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D183); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** TestFlight build 2171 at 91ddab1 (ADR 230; every stage measured); web at b3316c2 (the owner deploys 91ddab1); the Mac app at 1d9a87d; the relay on Evolu 8.27.2. Not in TestFlight yet: ADR 208 decision 15, ADR 228, ADR 224 decision 3, ADR 231, ADR 212 decisions 15–17. Next numbers: D186, B-198, R-545, OQ-36, ADR 232.
**Full runs:** 911124f's passed (25 WebKit internal faults, 2 the run before: watch). Scoped review 4 (2026-11-24): R-536, R-537 debt, R-538–R-541, R-543 minor, open; R-544 decided (the owner, 2026-11-24: the series' toast says "Do date → …", an ADR 229 amendment, in the minor batch). Review 3's R-532–R-535 open, one unit.
1. **Background wakes (ADR 208):** 2026-11-24 12:06 on build 2171: a wake's page wrote nothing after 0.9 s (no 20 s line) until iOS ended it at 25.6 s: the page paused, not sync slow (a guess); ADR 231 in the next build is the test. Keep collecting, then sync at once on a wake or push wakes (ADR 213) before the launch.
1x. **Slow unlocks, B-195, B-196, first:** ADR 224's amendment (accepted): WebKit's worker run loop after a sleep with a timer pending (bug 301665), frames named; the trigger unknown (the Mac repro hit once in four sleeps). Decision 3's parts built (f2bf9a4) and ADR 231 (6e83153, R-542 in f5f2ae2). Next, in order: scoped review 4's findings (debt first, a unit each), B-180, B-173, B-174, R-532–R-535; one TestFlight build only after all of it (the owner, 2026-11-24).
1z. **ADR 225** (build 2102): the morning summary fires on the iPhone (the owner, 2026-11-24); the owner checks the Mac.
1w. **ADR 226 in TestFlight build 2118** (User Timing on every job and step; the web view inspectable from Safari, iOS 16.4+; `setInspectable` is in the binary): the owner records Safari → Develop → the iPhone → Cinnabar → Timelines through a slow unlock. Off at the launch (decision 4).
1y. **The filter language, after launch:** title-or-notes, tag hierarchy, grouping by tag, `parent:"X"`, Unicode case (ADR 227 decision 4).
1a. **ADR 215's comment rule: on, as a ratchet** (the owner, 2026-11-23: the amendment of that day): `eslint/cinnabar/history-reference` counted per file by `arch:check` from 3,809 references; no removal sweep, a reference goes when its comment is touched. Later, each its own choice: a scripted pass over pure decoration, the targeted pass (write paths, sync, the queue), the fresh read. The stash's "ADR 215 history-refs" entry is dropped (its detector committed; its tracked part was ADR 218 work in progress, all of it in HEAD; `git stash apply ef19181826` while git keeps it).
1b. **ADR 219 (the Mac app updates itself), accepted, with the owner at the Mac** (keys, notarization, the repository public first). **Needed before the website goes live:** its home page says every version keeps itself current, and its FAQ that the Mac app updates itself (the owner, 2026-11-23).
1d. **ADR 213 (push wakes), 214 (sealed reminders):** proposed, after the launch. ADR 217's two review notes go with its next change.
1f. **Before the launch:** *Diagnostics* off Settings, or reachable only from a hidden command (ADR 208 decision 13).
1e. **The website:** the owner sets up Cloudflare Email Routing for support@; at the launch: What's new's version and date, screenshots, download and App Store links; B-183 before the privacy page is final.
2. **At the Mac, the owner's:** the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3a. **The third user test's leftovers:** after ADR 228, ADR 212's amendment of 2026-11-23 (accepted): decisions 15–17 built; next B-180, B-173, B-174; R-532–R-535 with the note of review 8 on d1cbba6 (task-options.test restores the trashed task and reads its [DATA-12] value).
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
