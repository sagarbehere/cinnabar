# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-26, the hundred-and-twenty-ninth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the web app and TestFlight build 2359, both at 72dd4e5 (after its full run passed); the Mac app at 0eb49b5 (code as cf5782c); the relay on Evolu 8.27.2. **Next numbers:** D189, B-222, R-603, Q151, OQ-36, ADR 237, UI-118. **Full run:** 72dd4e5's passed (10.9 min).

**In order** (the owner, 2026-11-26):
0. **Now:** R-567's privacy manifest (the owner's yes, 2026-11-26; no ITMS-91053 email so far): `PrivacyInfo.xcprivacy` declaring the file-timestamp category with C617.1, no tracking, no data collected, as `docs/reviews/2026-11-26-required-reason-apis.md` says (Apple's list read again 2026-11-26 from its documentation data: the same five categories; build 2359's binary imports `stat` and `fstat` only). Wired into the Xcode project's resources, a test holding it, ADR 207's *As built*; in the next build.
1. **The owner's checks on build 2359:** a reminder's notification and its tap opening the app; Help → About → *Support* opening Mail; ADR 236's device checks; B-218 (the notifications page opens directly); the export once on the iPhone (R-556's hand check); and from build 2277 on (B-210, Q149), whether *Diagnostics* show the reload acting at a stuck unlock.
2. **The 2026-11-25 review's findings still open:** R-550 (Phase 7's week on the iPhone and its hand checks, Join's scanner among them, recorded in ADR 207's *As built*); launch-bound after the owner's yes on `~/cinnabar-launch/`: R-551 (ADR 219). The scoped review and `npm run perf:sweep` (due: 34 product commits) stay deferred until the owner says (2026-11-26). B-221 (docs:check's shared bare names) when the owner map is next touched. The website's commit in `~/experiments/cinnabar-website` stays **unpushed** (a push may deploy).
3. **Launch prep, the owner's turn:** the checklist and drafts in `~/cinnabar-launch/` (App Store texts and privacy answers, the website's privacy and support additions, B-209). Claude's items after the owner's yes: the website edits; the repository audit's second half (the history with a secret scanner); ADR 219's code. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`: the iPhone's week, the iPad's hand checks); background wakes from the owner's *Diagnostics* (ADR 231's measure: wakes with a time limit); the stall's trigger (ADR 224's open question); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch. Before the website goes live: ADR 219 and the site's pages saying so.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- Cloudflare Email Routing for support@.
- At the Mac (the Save dialog for export, [UI-91], checked by the owner 2026-11-26: works): ADR 233's Mac hand check (its amendment 2: locked two minutes, a "Shown again" line on the console); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
