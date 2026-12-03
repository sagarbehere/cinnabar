# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-02, the hundred-and-thirty-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.10.1 at 77dea68 (2026-12-03: the Mac app's release v0.10.1, TestFlight build 2532, the web app); the relay on Evolu 8.27.2. **Next numbers:** D193, B-242, R-634, Q152, OQ-36, ADR 246, UI-120. **Full run:** 6c29186's passed (2026-12-02); the 2026-12-02 scoped review is closed (R-625–R-633).

**In order:**
0. **The App Store submission** (the owner, 2026-12-03: good enough for a public release; `~/cinnabar-launch/launch-checklist.md`): build 2532 (0.10.1). Next: the screenshots, the views the owner chose (2026-12-03): Today, Upcoming, a task's details, and the quick entry with a typed date ("Call Mom tomorrow #calls"); iPhone 6.9″ (1320×2868: a Pro Max Simulator, to be made with `xcrun simctl create`; none exists) and iPad 13″ (2064×2752: the "iPad Pro 13-inch (M5)" Simulator); the native build on the Simulator, the website's demo account (`~/experiments/cinnabar-website/scripts/screenshots/`: `export.mjs` seeds with `today=2026-09-27`, so export with the shot's own date, or the tasks read overdue on a Simulator at today's date) imported through Settings → Data; light, unless the owner asks for dark too; then the App Store Connect forms (his: the listing from `drafts.md`, privacy "Data Not Collected", the age rating) and submit, manual release; on approval the website's `APP_STORE_URL` and What's new, its deploy, then the release and the announcement. The owner sets his Logbook to *Flat* (ADR 245).
1. **ADR 243's lines on the devices:** 0.10.0 carries them (errors, repairs, sync, the start, the account, clicks, reloads, the permission, the Mac's update check and short showings; the shell reloads a page whose process WebKit ended). The storage estimate in the account's line waits for a check on the iPhone and the Mac (decision 13).
2. **The click guard's week (ADR 242's amendment, decision 4):** watching from the first build that carries it (the Mac app, TestFlight, the web app); then the owner reads Help → Diagnostics' "Click guard" lines and decides: on, or off and removed (B-238).
3. **The quickstart video's narration unit (B-235)**; then the video on the website, then the "Why Cinnabar" video.
4. **0.10.0 on the iPhone:** the morning summary opening Today, a tap not swallowed (on the Mac, 0.9.0's banner offered 0.10.0 and its *Download* opened the update steps: the owner, 2026-12-01).
5. **Phase 7's week on the iPhone** (from 2026-11-26, ends 2026-12-03 at the earliest with no data loss; ADR 207's *As built*); the iPad's hand checks.
6. **Launch** (`~/cinnabar-launch/launch-checklist.md`): the website is live (2026-11-30); the App Store submission after the week (manual release, screenshots, the scoped review first); then the links and the announcement. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`); background wakes from the owner's *Diagnostics* (ADR 231); the stall's trigger (ADR 224); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch; a free public relay (the owner asked 2026-12-01: the VPS relay with per-owner quotas before any Cloudflare port, and its place beside paid hosted sync).

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- ADR 243 by hand, when it happens: a page whose process WebKit ends comes back by itself (no test can end it). (The start and account lines showed on the Mac and the iPhone, 2026-12-01.)
- At the Mac, when they happen: a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator. (The Mac's start lines and ADR 233's "Shown again" after a long hide showed in 0.10.0's log, 2026-12-01.)

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
