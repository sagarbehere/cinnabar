# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-21, after ADR 263's build and its review's fixes._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Started by the owner 2026-12-06** ("no reason to hold off"), to ADR 250's build order; `docs/status.json` is `{"phase": 8}`. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.11.0 at 10d7e3e (the Mac app on GitHub; TestFlight build 2758, for the App Store, 2026-12-09); the web app at f80842d (2026-12-10); the relay on Evolu 8.27.2; the agent 0.1.0 (`agent-v0.1.0`, built at 243b9ad, 2026-12-18), its feed on the website. **Next numbers:** D221, AGENT-50, DATA-70, B-285, R-743, Q164, OQ-40, ADR 265, UI-125, CMD-65, FILT-32.

**In order:**
1. **0.12.0 (apps and agent, one pile)** by *Release order* (`docs/runbooks.md`, ADR 254): ADR 261, ADR 262, B-227, the scoped review's fixes; reminders retired (ADR 263). Next: (a) the full run and `perf:sweep` on the final commit; (b) from it, the new TestFlight build and the Mac release built again (no version commit: ADR 263 decision 5); (c) the owner updates his iPhone, expires build 2960, then submits for the App Store; his checks: B-280, a `cinnabar://task/<id>` link on the Mac and iPhone, app closed and open, ⌥C in the Mac app and Safari ([UI-124], [CMD-64]); (d) at home, his account move by the runbook (*Moving the owner's account to a fresh one*); (e) the mark, the Mac's publish, the web app, agent 0.1.1 (an upgrade, not needed to unblock agents: ADR 263 decision 6).
2. **Phase 8:** the agent in normal use (its gates in `docs/runbooks.md`; paused until the account move); left: B-249's logging out and in on the Mac, when the owner says; the phase's exit when the owner calls it.
3. **0.11.0:** out everywhere; next, the announcement (the owner, 2026-12-04).
4. **B-237:** the owner decides on the teardown fault.
5. **The owner:** *Count in sidebar* for his Cinnabar view (ADR 248); the click guard's lines (B-238).
6. **The quickstart video's narration (B-235)**, the website, the "Why" video.

**Later:** background wakes (ADR 231); the stall's trigger (ADR 224); ADR 213; ADR 247 when the owner decides; desktop apps for Windows and Linux (B-226), not alongside Phase 8; the rest in `docs/backlog.md`.

## Waiting on the owner

- [DATA-23]'s refusal words for a done copy: kept unless he changes them.
- Whether to cap `arch:check`'s ESLint threads by free memory: 25 GB at 10 threads (50 s), 12.5 GB at 4 (115 s), measured 2026-12-07.
- ADR 247 (proposed): whether and when.
- OQ-36 (raised by the owner, 2026-12-07): whether a task holding a value this version can't read says it needs attention; recommended (b), designed with rendered options before an ADR.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
