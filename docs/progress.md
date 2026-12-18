# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-18, the hundred-and-fifty-second session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Started by the owner 2026-12-06** ("no reason to hold off"), to ADR 250's build order; `docs/status.json` is `{"phase": 8}`. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.11.0 at 10d7e3e (the Mac app on GitHub; TestFlight build 2758, for the App Store, 2026-12-09); the web app at f80842d (2026-12-10); the relay on Evolu 8.27.2; the agent 0.1.0 (`agent-v0.1.0`, built at 243b9ad, 2026-12-18), its feed on the website. **Next numbers:** D220, AGENT-48, DATA-69, B-281, R-735, Q164, OQ-40, ADR 263, UI-122.

**In order:**
1. **The next native release (0.12.0)**, by *Release order* in `docs/runbooks.md` (ADR 254): holds ADR 260 (reminders; its plan in design review), B-227 (links to a task, ADR 250 decision 18) and B-266 (progress on a parent: ADR 262, principles settled, its look and a per-view choice waiting on the owner's look at the renders), the owner's choice 2026-12-18; then the scoped review; then the release, agent 0.1.1 right after the mark (0.1.0 refuses writes once a kind is written).
2. **Phase 8 (ADR 250's build order):** units 1–7 and unit 8's code done; decision 27 amended (*Amendment 5*, the owner, 2026-12-10: no week on a throwaway account; the real account directly, home zone and export confirmed by him). Gate 1 (the chaos test) passed at 2785f30. Gate 2 confirmed by the owner (*Amendment 5*), logged. Gate 3: the Mac (2026-12-15) and the VPS (2026-12-16) joined; Claude Desktop, Claude Code and Hermes checked (the gates' log). Hermes on the iPhone checked. Hermes past the ceiling checked 2026-12-18: gate 3 passed, the agent in normal use. B-249's logging out and in, when the owner says. Next agent release: B-279.
3. **0.11.0:** out everywhere; next, the announcement (the owner, 2026-12-04).
4. **B-237:** the owner decides on the teardown fault.
5. **The owner:** tries build 2758; *Count in sidebar* for his Cinnabar view (ADR 248); the click guard's lines (B-238).
6. **The quickstart video's narration (B-235)**, the website, the "Why" video.

**Built, awaiting the full run:** ADR 261 (the phone's date picker, 4dcf6ec and its review's fixes); then the owner's iPhone check, B-280.

**Parked:** ADR 260 (reminders as tasks with a bell, accepted 2026-12-18): built after the owner's next issue is weighed, with a design review first, for the next native release.

**Later:** background wakes (ADR 231); the stall's trigger (ADR 224); ADR 213; ADR 247 when the owner decides; desktop apps for Windows and Linux (B-226), not alongside Phase 8; the rest in `docs/backlog.md`.

## Waiting on the owner

- Whether to cap `arch:check`'s ESLint threads by free memory: 25 GB at 10 threads (50 s), 12.5 GB at 4 (115 s), measured 2026-12-07.
- ADR 247 (proposed): whether and when.
- OQ-36 (raised by the owner, 2026-12-07): whether a task holding a value this version can't read says it needs attention; recommended (b), designed with rendered options before an ADR.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
