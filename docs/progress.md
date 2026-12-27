# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-27, the session's end._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Started by the owner 2026-12-06** ("no reason to hold off"), to ADR 250's build order; `docs/status.json` is `{"phase": 8}`. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.12.0 at ca269a0 (the App Store's build 2987, live 2026-12-27; the Mac app on GitHub); the web app at 85fb253 (2026-12-27); the relay on Evolu 8.27.2; the agent 0.1.1 (`agent-v0.1.1`, built at 54f2387, 2026-12-27), its feed on the website. **Next numbers:** D221, AGENT-50, DATA-70, B-286, R-743, Q164, OQ-40, ADR 266, UI-125, CMD-65, FILT-32.

**In order:**
1. **0.12.0:** out everywhere 2026-12-27 (the App Store, the Mac, the web app, the website's export format page), and the agent 0.1.1; the account move done 2026-12-26 and settled 2026-12-27.
2. **Phase 8:** the agent in normal use (its gates in `docs/runbooks.md`; back in use in the new account 2026-12-26); its exit (the owner, 2026-12-27): Claude Code's and Hermes's `run_view`/`create_task`/`move_task` passed on 0.1.1 (runbook); left: `npm run test:chaos` on the current commit, alone, in a break from finzytrack's work (it loads most cores ~30 min); no full run owed meanwhile: since 381a40b's only the agent's `status` line changed (f03cb29), its tests passed in verify:fast and nothing else the full run adds can catch it (the owner's rule, 2026-10-31); the next agent release's build needs one anyway; then the exit recorded in ADR 250's *As built*, `docs/status.json` as the owner decides (no Phase 9 yet).
3. **The announcement** (the owner, 2026-12-04, then of 0.11.0; now of 0.12.0), if he still wants one.
4. **B-237:** the owner decides on the teardown fault.
5. **The owner:** *Count in sidebar* for his Cinnabar view (ADR 248); the click guard's lines (B-238).
6. **The quickstart video's narration (B-235)**, the website, the "Why" video.

**Later:** background wakes (ADR 231); the stall's trigger (ADR 224); ADR 213; ADR 247 when the owner decides; native apps for Windows and Linux (B-226) and Android (B-225), only if enough people ask (the website's FAQ, by email); the rest in `docs/backlog.md`.

## Waiting on the owner

- [DATA-23]'s refusal words for a done copy: kept unless he changes them.
- Whether to cap `arch:check`'s ESLint threads by free memory: 25 GB at 10 threads (50 s), 12.5 GB at 4 (115 s), measured 2026-12-07.
- ADR 247 (proposed): whether and when.
- OQ-36 (raised by the owner, 2026-12-07): whether a task holding a value this version can't read says it needs attention; recommended (b), designed with rendered options before an ADR.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
