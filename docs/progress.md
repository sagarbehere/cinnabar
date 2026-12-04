# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-03, the hundred-and-thirty-third session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.10.1 at 77dea68 (2026-12-03: the Mac app's release v0.10.1, TestFlight build 2532, the web app); the relay on Evolu 8.27.2. **Next numbers:** D193, B-242, R-634, Q152, OQ-36, ADR 249, UI-120. **Full run:** 6c29186's passed (2026-12-02); the 2026-12-02 scoped review is closed (R-625–R-633).

**In order:**
0. **The App Store submission: in Apple's review** (submitted by the owner 2026-12-03: build 2532, 0.10.1, manual release). On approval: the website's `APP_STORE_URL` and What's new, its deploy, then the owner releases, then the announcement. The owner sets his Logbook to *Flat* (ADR 245). Screenshots for a later version: App Store Connect now asks for the iPhone **6.3″** size (1206×2622, the iPhone 18 Pro Simulator) and the iPad 13″ (2064×2752), not 6.9″; the set and the tools that made them are in `~/cinnabar-launch/app-store-screenshots/` (`tools/wi.py` runs JS in the Simulator app's web view through `webinspectord_sim`'s socket, no taps; the demo's dates were shifted to the shot's day, since the fixture's are fixed around 27 September; the iPad's window-resize handle is painted out).
1. **ADR 243's lines on the devices:** 0.10.0 carries them (errors, repairs, sync, the start, the account, clicks, reloads, the permission, the Mac's update check and short showings; the shell reloads a page whose process WebKit ended). The storage estimate in the account's line waits for a check on the iPhone and the Mac (decision 13).
2. **The click guard's week (ADR 242's amendment, decision 4):** watching from the first build that carries it (the Mac app, TestFlight, the web app); then the owner reads Help → Diagnostics' "Click guard" lines and decides: on, or off and removed (B-238).
3. **The quickstart video's narration unit (B-235)**; then the video on the website, then the "Why Cinnabar" video.
4. **0.10.0 on the iPhone:** the morning summary opening Today, a tap not swallowed (on the Mac, 0.9.0's banner offered 0.10.0 and its *Download* opened the update steps: the owner, 2026-12-01).
5. **Phase 7's week on the iPhone** (from 2026-11-26, ends 2026-12-03 at the earliest with no data loss; ADR 207's *As built*); the iPad's hand checks.
6. **Launch** (`~/cinnabar-launch/launch-checklist.md`): the website is live (2026-11-30); the App Store submission after the week (manual release, screenshots, the scoped review first); then the links and the announcement. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`); background wakes from the owner's *Diagnostics* (ADR 231); the stall's trigger (ADR 224); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch; a free public relay (ADR 247, proposed: the second VPS, access codes, no address-to-account link; the owner to decide whether and when).

## Waiting on the owner

- ADR 248 (counts without Someday: the heading shows both numbers, each view's badge chooses), proposed: accept or change it; then one unit, shipped in a native release before the web app (ADR 240 decision 4). ADR 247 (the free relay), proposed, waits on the owner's whether and when.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- ADR 243 by hand, when it happens: a page whose process WebKit ends comes back by itself (no test can end it). (The start and account lines showed on the Mac and the iPhone, 2026-12-01.)
- At the Mac, when they happen: a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator. (The Mac's start lines and ADR 233's "Shown again" after a long hide showed in 0.10.0's log, 2026-12-01.)

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
