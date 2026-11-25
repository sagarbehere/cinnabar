# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-25, the hundred-and-twenty-fifth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** TestFlight build 2258 at cf5782c (ADR 232 whole, ADR 233, OQ-35's (b)); web and the Mac app at 0eb49b5 (code as cf5782c); the relay on Evolu 8.27.2. **Next numbers:** D187, B-211, R-603, Q151, OQ-36, ADR 234. **Full run:** 0fef4ab's, passed (the review's fixes, units 2–7).

**In order** (the owner, 2026-11-25; every question of the review answered, as recommended: the report's *The owner's answers*):
1. **B-210, ADR 233's amendment (accepted):** the stuck check's mark at the hide; a stuck-reload test with the window's focus before the showing; with it Q149 (the Mac app reloads too, its line to the console until B-106). Then a full run and, at the owner's word, a TestFlight build; the owner's *Diagnostics* say whether the reload acts.
2. **The review's findings, now all workable** (`docs/reviews/2026-11-25-architecture-review.md`, each status line says what is done): R-554 (screen openers; first settle whether `idle()` covers the change signal's refresh); R-555 (ADR 205's amendment, accepted); R-559 + R-561 + R-569 (the page shown again: one probe, one hide owner, one reload owner); R-575 (Q146); R-576 (Q143); R-585 (Q142, a [UI-86] line); R-592 (Q147); R-595 (Q144: render before and after for the owner); Q148 (one more start when shown after a background failure); R-579, R-571–R-574, R-577, R-578, R-588, R-589, R-591, R-593, R-596–R-602, R-566. Then R-557 (Q139: read Evolu's per-device id first, then ADR 234 proposed); R-562 (Q138: the oldest Simulator, at a quiet moment). Launch-bound, after the owner's yes on `~/cinnabar-launch/`: R-551, R-552.
3. **Launch prep, the owner's turn:** the checklist and drafts in `~/cinnabar-launch/` (App Store texts and privacy answers, the website's privacy and support additions, B-209). Claude's items after the owner's yes: the website edits; the repository audit's second half (the history with a secret scanner); ADR 219's code. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`: the iPhone's week, the iPad's hand checks); background wakes from the owner's *Diagnostics* (ADR 231's measure: wakes with a time limit); the stall's trigger (ADR 224's open question); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch. Before the website goes live: ADR 219 and the site's pages saying so.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- Cloudflare Email Routing for support@.
- At the Mac: the Mac app rebuilt, its Save dialog ([UI-91]); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
