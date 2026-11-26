# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-26, the hundred-and-twenty-sixth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** TestFlight build 2277 at 4dfa00e (ADR 233 and its two amendments; without a full run: one snapshot timed out at load 17, the suite passed alone); web and the Mac app at 0eb49b5 (code as cf5782c); the relay on Evolu 8.27.2. **Next numbers:** D188, B-212, R-603, Q151, OQ-36, ADR 234. **Full run:** 4baf390's, passed (B-210, Q149 and the review's R-554, R-555, R-559, R-561, R-569, R-575, R-576, R-585, R-592, R-597).

**In order** (the owner, 2026-11-25; every question of the review answered, as recommended: the report's *The owner's answers*):
1. **Build 2277 (B-210, Q149):** the owner's *Diagnostics* say whether the reload acts at a stuck unlock.
2. **The review's findings left** (`docs/reviews/2026-11-25-architecture-review.md`, each status line says what is done): R-595 (Q144: render before and after, open them on the owner's screen before committing); Q148 (one more start when shown after a background failure); R-579, R-571–R-574, R-577, R-578, R-588, R-589, R-591, R-593, R-596, R-598–R-602, R-566 (grouped where they share files). Then R-557 (Q139: read Evolu's per-device id first, then ADR 234 proposed and shown); R-562 (Q138: the oldest Simulator; the owner's yes, 2026-11-26). Launch-bound, after the owner's yes on `~/cinnabar-launch/`: R-551, R-552.
2b. **The owner's items from the week of use** (2026-11-26: "a few more things … before creating the next TestFlight build"): ask for the list once the review's findings are done; each into the backlog, cause before fix; then the next TestFlight build at the owner's word.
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
