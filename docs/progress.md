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

**Deployed:** TestFlight build 2258 at cf5782c (ADR 232 whole, ADR 233, OQ-35's (b)); web and the Mac app at 0eb49b5 (code as cf5782c); the relay on Evolu 8.27.2. **Next numbers:** D187, B-210, R-603, Q151, OQ-36, ADR 234. **Full run:** cf5782c's, passed.

**In order** (the owner, 2026-11-25):
1. **The comprehensive review's findings, with the owner** (`docs/reviews/2026-11-25-architecture-review.md`, R-550–R-602, Q137–Q150; `perf:sweep` passed at 0eb49b5): nothing fixed until the owner has chosen; then its order of work. It stood in for the scoped review.
2. **Launch prep, the owner's turn:** the checklist and drafts in `~/cinnabar-launch/` (outside the repository: App Store texts and privacy answers, the website's privacy and support additions, B-209). Claude's items after the owner's yes: the website edits; the repository audit's second half (the history with a secret scanner); ADR 219's code. Nothing published without the owner's yes.

**Then:** background wakes and unlocks from the owner's *Diagnostics* on build 2258: whether ADR 233's reload acts (its `stuck` lines) and how often a write keeps it from acting (ADR 233's revisit); ADR 213 if wakes rarely end up to date; B-173, B-174 on the iPhone; Phase 7's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`, B-158 to watch, then B-152. Before the website goes live: ADR 219 (the Mac app updates itself, with the owner at the Mac), and the site's home page and FAQ saying so; What's new's version and date, screenshots, download and App Store links.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- Cloudflare Email Routing for support@.
- At the Mac: the Mac app rebuilt, its Save dialog ([UI-91]); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
