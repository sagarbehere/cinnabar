# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-25, the hundred-and-twenty-fourth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** TestFlight build 2217 at 9a5492b; web at b3316c2; the Mac app at 1d9a87d; the relay on Evolu 8.27.2. **Next numbers:** D187, B-210, R-550, OQ-36, ADR 234. **Full run:** e2a60d3's, its snapshots updated in 9146242.

**In order** (the owner, 2026-11-25):
1. **ADR 232 unit 5:** Help → Diagnostics (iPhone and iPad), the privacy line (decision 8), off Settings → Notifications; the *Detailed timing* switch and its note spaced from the lines, the wakes' summary in a place of its own; a story, an end-to-end test.
2. **ADR 232 unit 6:** no user text in the log (decision 7): a type for a log detail only core makes, the marker test over every path, a failure's reason as its type and code (`failureWords`); B-208 with it.
3. **OQ-35's (b):** the [DATA-39] rename in the merge import's own undo step, one toast naming it; spec [EXP-06], [DATA-39] first; a two-replica test.
4. **ADR 233's build** (D186's thresholds), its always-on line; B-205 with it.
5. **The full run; one TestFlight build** with all of it (no `--inspectable`).
6. **Launch prep:** a checklist, each item the owner's or Claude's (App Store listing and privacy answers, website, support@, ADR 219, the repository public, B-209: the website's half of B-183); drafts of Claude's texts; nothing published without the owner's yes.
7. **Then one comprehensive review** of the code as a whole (`docs/reviews/prompt.md`, with `npm run perf:sweep`), after asking the owner; the scoped review the full run asks for waits for it.

**Then:** background wakes from the owner's *Diagnostics* summaries (ADR 208; ADR 213 if wakes rarely end up to date); B-173, B-174 on the iPhone; Phase 7's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`, B-158 to watch, then B-152. Before the website goes live: ADR 219 (the Mac app updates itself, with the owner at the Mac), and the site's home page and FAQ saying so; What's new's version and date, screenshots, download and App Store links.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- Cloudflare Email Routing for support@.
- At the Mac: the Mac app rebuilt, its Save dialog ([UI-91]); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
