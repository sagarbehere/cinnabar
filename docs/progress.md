# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-25, the hundred-and-twenty-fourth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D183); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** TestFlight build 2217 at 9a5492b (everything through 2026-11-24's list); web at b3316c2 (the owner deploys 9a5492b); the Mac app at 1d9a87d; the relay on Evolu 8.27.2. Next numbers: D187, B-209, R-550, OQ-36, ADR 234.
**Full runs:** f474248's passed; none since (units of ADR 232 since: run one before the TestFlight build). Scoped review 2 of 2026-11-24: every finding fixed (R-545–R-549, B-198, B-199).
1. **Background wakes (ADR 208):** 2026-11-24 12:06 on build 2171: a wake's page wrote nothing after 0.9 s (no 20 s line) until iOS ended it at 25.6 s: the page paused, not sync slow (a guess); ADR 231 in the next build is the test. Keep collecting, then sync at once on a wake or push wakes (ADR 213) before the launch.
1x. **Slow unlocks:** ADR 224's Mac rounds (its last notes): a repro on demand, not the ticker, a stuck worker's replacement frees its lock at once. **ADR 233 accepted (the owner, 2026-11-25): reload when shown again if the database doesn't answer in 1.5 s after a hide of 60 s, only when no write waits (D186); nothing of Evolu's insides; not built yet.** The WebKit report and the Evolu issue are drafted in `~/cinnabar-webkit-report/` (`report.md`, `repro.html`, `evolu-issue.md`): the owner checks the one-page repro with one sleep, then posts both.
1g. **Then, in order:** OQ-35's (b) (the merge import's rename in its own undo step, one toast naming it: spec [EXP-06], [DATA-39] first, a two-replica test); ADR 233's build; the full run; one TestFlight build with all of it; then step 5 of the owner's list: the launch checklist (each item the owner's or Claude's: App Store listing and privacy answers, website, support@, ADR 219, the repository public, B-183), drafts of Claude's texts, nothing published without the owner's yes.
1a. **ADR 215's comment rule: on, as a ratchet** (the owner, 2026-11-23: the amendment of that day): `eslint/cinnabar/history-reference` counted per file by `arch:check` from 3,809 references; no removal sweep, a reference goes when its comment is touched.
1b. **ADR 219 (the Mac app updates itself), accepted, with the owner at the Mac** (keys, notarization, the repository public first). **Needed before the website goes live:** its home page says every version keeps itself current, and its FAQ that the Mac app updates itself (the owner, 2026-11-23).
1f. **ADR 232, Diagnostics at the launch (accepted):** units 1–4 built (removals; 1,000 lines, start line, header; wakes measured as a whole, two wakes joined; *Detailed timing*, the trace compact and ended at a hide). **Left: unit 5** (Help → Diagnostics, the privacy line, off Settings → Notifications, a story and an end-to-end test; the *Detailed timing* switch and its note spaced apart from the lines, the wakes' summary given its own place: the snapshot of 2026-11-25 runs them together), **unit 6** (no user text: a type for a log detail that only core makes, and the marker test over every path; a failure's reason as its type and code only, `failureWords` the place). Its *As built* says what differs (no "connected at"; the page's last run, not its longest pause).
1e. **The website:** the owner sets up Cloudflare Email Routing for support@; at the launch: What's new's version and date, screenshots, download and App Store links; B-183 before the privacy page is final.
2. **At the Mac, the owner's:** the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3a. **The third user test's leftovers:** ADR 212's decisions 15–17 built; B-173, B-174 on the iPhone; B-180's cause found (OQ-35).
4. **Phase 7** (ADR 207's *As built*): the owner's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`; B-158 to watch; then B-152.
- The Mac stays awake while a Claude Code session is open (user hooks, `~/.claude/scripts/awake.sh`; the owner, 2026-11-24): no bare `caffeinate`. A budget missed under load is the runner's to retry (ADR 217); an UNMEASURED one is measured again on a quiet machine.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- The Mac app rebuilt at the Mac, its Save dialog ([UI-91]). (Checked by the owner, 2026-11-25: the real account runs on the native iPhone app; its data erased there, it joined again by scanning the Mac app's QR code and synced: "It worked perfectly".)

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
