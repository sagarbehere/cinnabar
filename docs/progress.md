# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-06, the hundred-and-thirty-fifth session's end._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Started by the owner 2026-12-06** ("no reason to hold off"), to ADR 250's build order; the first session bumps `docs/status.json` to `{"phase": 8}`. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the web app and TestFlight build 2553 at b449c45 (2026-12-04: ADR 248, ADR 249 and its amendment); 0.10.1 at 77dea68 (the Mac app; build 2532 in Apple's review); the relay on Evolu 8.27.2. **Next numbers:** D194, AGENT-20, B-246, R-641, Q152, OQ-36, ADR 251, UI-120. **Full run:** a50bbbf's passed but one FLAKY snapshot (a bare 5 s screenshot timeout under load), fixed and rerun alone (77bdce6, the visual run's timeouts now stretched). Since b449c45, undeployed by the owner's choice (it waits for 0.10.2): the filter pill's cap removed; the key queue's fix; the 2026-12-04 scoped review's findings (R-634–R-640); undo never takes back what was added since, and a completion undone whole or not at all (ADR 080's amendment, [CMD-15], [DATA-59], [DATA-60]).

**In order:**
1. **The key queue's fix (805c3be–e8dd39a), undeployed:** the flaky `repeat.spec.ts:14` was a real fault (an Enter in the palette dropped behind an Esc that closed an earlier one); fixed ([CMD-28]), its state now one value through `keyTurn` (R-634); it goes out with 0.10.2. Watch `repeat.spec.ts:14` in the next full runs.
2. **The teardown fault (B-237), seen twice:** its source unknown (analysis in B-237); the owner decides whether the full run records what Vitest hears at teardown.
3. **The owner:** tries build 2553 on the iPhone (the header and the quick filter's bar); sets his Cinnabar view's *Count in sidebar* to *Excluding Someday* if he had switched its count on by hand (ADR 248).
4. **The App Store: 0.10.1 released by the owner 2026-12-04** (build 2532; the app's Apple ID 6836605379). Live on the App Store (`https://apps.apple.com/app/id6836605379`) and linked from the website (88a6796, pushed; the site has no What's new page). **The announcement waits for 0.10.2** (the owner, 2026-12-04). Then 0.10.2 on the iPhone and the Mac together (the owner, 2026-12-04: no build swapped into the review, no Mac release before it), with what is undeployed then. The owner sets his Logbook to *Flat* (ADR 245). Screenshots: `docs/runbooks.md`.
5. **The click guard's week (ADR 242's amendment, decision 4):** the owner reads Help → Diagnostics' "Click guard" lines and decides: on, or off and removed (B-238).
6. **The quickstart video's narration unit (B-235)**; then the video on the website, then the "Why Cinnabar" video.
7. **On the iPhone:** ADR 243's lines (the account line's storage estimate waits for a check on the iPhone and the Mac, decision 13); a tap not swallowed.

**Due, held by the owner's rule** (scoped reviews wait for findings and week-of-use items): a scoped review and `perf:sweep` (6 product commits since a08d227).

**Phase 8 now (ADR 250's build order):** unit 1 done (11fcc17); unit 2, the home time zone, timed to ship with 0.10.2 (a new synced setting needs a native release); then the spike (decision 26) before any core work. Each unit's plan reviewed by a fresh reviewer before code (the owner's rule). **Left for unit 6** (the writes' spec): [AGENT-10] refuses a repeat (decision 4 gives phrases), [AGENT-12] reopens through `update_task` (the table has `reopen_task`), [AGENT-04] and [AGENT-11] return choices as errors (decision 5: results); with unit 5 or 6, "every agent's change" worded as `updated by` starting with `agent:` (a device may be called `my agent:x`).

**Then:** Phase 8, designed and accepted as ADR 250 (2026-12-05: the agent a device with guard rails; 24 tools; build order: spec catch-up, home time zone, spike, core, `apps/agent`, writes, installs, rollout); built when the owner starts it. It ships as per-system downloads, macOS and Linux, Windows through WSL (amended 2026-12-06; the spike tries a `node:sqlite` driver for a native Windows agent); background wakes from the owner's *Diagnostics* (ADR 231); the stall's trigger (ADR 224); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch; ADR 247 (a free public relay, proposed) when the owner decides.

## Waiting on the owner

- ADR 247 (proposed): whether and when.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
