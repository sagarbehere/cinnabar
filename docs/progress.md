# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-06, the hundred-and-thirty-sixth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Started by the owner 2026-12-06** ("no reason to hold off"), to ADR 250's build order; `docs/status.json` is `{"phase": 8}`. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the web app and TestFlight build 2553 at b449c45 (2026-12-04); 0.10.1 at 77dea68 (the Mac app; build 2532 on the App Store); the relay on Evolu 8.27.2. **Next numbers:** D195, AGENT-20, B-247, R-641, Q152, OQ-36, ADR 252, UI-120.

**Undeployed, waiting for 0.10.2** (the owner's choice): the filter pill's cap removed; the key queue's fix ([CMD-28]; watch `repeat.spec.ts:14`); R-634–R-640; ADR 080's amendment (undo); the `agent:` label; **the home time zone ([DATA-42], ebf2efa), a new synced setting: the native apps first, then the web (ADR 240 decision 4), so no web deploy from main before 0.10.2's native release** (a web hotfix deploys from a commit before ebf2efa).

**In order:**
1. **Phase 8 (ADR 250's build order):** units 1–3 done (the spike: `docs/reviews/2026-12-06-phase-8-spike.md`; Evolu asked about the `node:sqlite` route on their issue #759, waiting). **Unit 4 (core), to its reviewed plan `docs/reviews/2026-12-06-unit-4-plan.md`** (the owner's answers: ADR 250's *Amendment 2*): 4a done (the queue and change tracker in core); next 4b-1 (local tables in the storage contract; its plan `docs/reviews/2026-12-06-unit-4b1-plan.md`), then 4b-2, 4c-1, 4d, 4e, 4f, 4g, 4h, 4i; 4c-2 only once the owner accepts **ADR 251 (proposed)**. Each sub-unit: its plan checked by a fresh reviewer, built, reviewed per commit; a full run after the risky ones (R in the plan). 4a's review notes F2 and F4 (two comments: `log-detail.ts:6` calls `JobName` the runner's; `serial-queue.ts`, `change-tracker.ts` say the agent already uses them) are fixed in 4b-1. **Left for unit 6:** [AGENT-10] refuses a repeat (decision 4 gives phrases), [AGENT-12] reopens through `update_task` (the table has `reopen_task`), [AGENT-04] and [AGENT-11] return choices as errors (decision 5: results); the 2025-era session route for Hermes (spike §5); a decline taken as a refusal (spike §6); "every agent's change" worded as `updated by` starting with `agent:`. B-246 before the rollout.
2. **0.10.2** on the iPhone and the Mac together, then the announcement (the owner, 2026-12-04); the owner sets his Logbook to *Flat* (ADR 245). Screenshots: `docs/runbooks.md`.
3. **The teardown fault (B-237):** the owner decides whether the full run records what Vitest hears at teardown.
4. **The owner:** tries build 2553 (the header, the quick filter's bar); *Count in sidebar* for his Cinnabar view (ADR 248); the click guard's lines, on or off (B-238).
5. **The quickstart video's narration (B-235)**, then the website, then the "Why Cinnabar" video.

**Due, held by the owner's rule:** a scoped review and `perf:sweep`.

**Later:** background wakes from *Diagnostics* (ADR 231); the stall's trigger (ADR 224); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158; ADR 247 when the owner decides; Windows and Linux desktop apps (B-226), not alongside Phase 8.

## Waiting on the owner

- ADR 251 (proposed): repairs never rewrite what this version can't read; before 4c-2.
- ADR 247 (proposed): whether and when.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
