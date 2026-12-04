# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-04, the hundred-and-thirty-fourth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the web app and TestFlight build 2553 at b449c45 (2026-12-04: ADR 248, ADR 249 and its amendment); 0.10.1 at 77dea68 (the Mac app; build 2532 in Apple's review); the relay on Evolu 8.27.2. **Next numbers:** D193, B-244, R-634, Q152, OQ-36, ADR 250, UI-120. **Full run:** b449c45's passed (2026-12-04). Since then, undeployed by the owner's choice (it waits for more changes): the filter pill's cap removed (1725d46, reviewed clean).

**In order:**
1. **The flaky `repeat.spec.ts:14` (WebKit, 6× under load; last 2026-12-04):** *Skip this one* chosen in the palette and Enter, then no toast in 25 s. Find its trigger before a fix (rerun under load with a trace).
2. **A new teardown fault:** b449c45's test:evolu failed once at a load of ~98 with 16 `EnvironmentTeardownError`s ("Closing rpc while onUserConsoleLog was pending") from `time-section.test.ts`, every test passing; clean alone. Find what logs after its tests end.
3. **A scoped review is due** (8 product commits since the 2026-12-02 one): `npm run perf:sweep` alone, then `docs/reviews/prompt.md`'s *Scoped review*.
4. **The owner:** tries build 2553 on the iPhone (the header and the quick filter's bar); sets his Cinnabar view's *Count in sidebar* to *Excluding Someday* if he had switched its count on by hand (ADR 248).
5. **The App Store: in Apple's review** (build 2532, 0.10.1, manual release; resubmitted 2026-12-04 with the recording and notes Apple asked for). On approval: the website's `APP_STORE_URL` and What's new, its deploy, the owner releases, then the announcement. Then 0.10.2 on the iPhone and the Mac together (the owner, 2026-12-04: no build swapped into the review, no Mac release before it), with what is undeployed then. The owner sets his Logbook to *Flat* (ADR 245). Screenshots: `docs/runbooks.md`.
6. **The click guard's week (ADR 242's amendment, decision 4):** the owner reads Help → Diagnostics' "Click guard" lines and decides: on, or off and removed (B-238).
7. **The quickstart video's narration unit (B-235)**; then the video on the website, then the "Why Cinnabar" video.
8. **On the iPhone:** ADR 243's lines (the account line's storage estimate waits for a check on the iPhone and the Mac, decision 13); 0.10.0's morning summary opening Today, a tap not swallowed; Phase 7's week (from 2026-11-26, no data loss; ADR 207's *As built*); the iPad's hand checks.

**Then:** Phase 7's exit (`docs/phases.md`); background wakes from the owner's *Diagnostics* (ADR 231); the stall's trigger (ADR 224); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch; ADR 247 (a free public relay, proposed) when the owner decides.

## Waiting on the owner

- ADR 247 (proposed): whether and when.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
