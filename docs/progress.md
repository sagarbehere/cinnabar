# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-07, the hundred-and-fortieth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Started by the owner 2026-12-06** ("no reason to hold off"), to ADR 250's build order; `docs/status.json` is `{"phase": 8}`. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the web app and TestFlight build 2553 at b449c45 (2026-12-04); 0.10.1 at 77dea68 (the Mac app; build 2532 on the App Store); the relay on Evolu 8.27.2. **Next numbers:** D202, AGENT-37, B-248, R-641, Q152, OQ-37, ADR 253, UI-120.

**Undeployed, waiting for 0.10.2** (the owner's choice): the filter pill's cap removed; the key queue's fix ([CMD-28]; watch `repeat.spec.ts:14`); R-634–R-640; ADR 080's amendment (undo); Today's summary and reminders with its grouping gone (4d); the `agent:` label; **the home time zone ([DATA-42], ebf2efa), a new synced setting: the native apps first, then the web (ADR 240 decision 4), so no web deploy from main before 0.10.2's native release** (a web hotfix deploys from a commit before ebf2efa).

**In order:**
1. **Phase 8 (ADR 250's build order):** units 1–4 done (Evolu's issue #759, waiting). **Unit 5 (`apps/agent`), to `docs/reviews/2026-12-07-unit-5-plan.md`** (its review's findings and end notes win): 5a–5d done. Next: **5e-1** (`get_context`, `list_views`, `list_properties`, `list_tags`, `list_trash`), **5e-2** (`run_view`, `query`, `get_task`; a filter failing to parse holds the marker), **5f** (the command line: `join` reading the phrase with echo off; `token`, `host`, `origin`; `status` with `lockProblem`; `serve` wiring `openReplica`, `settingsSource`, `createRecorder`, `createAgentLog`, `coreLogger`; a child-process test reading stdout and stderr for the marker; `token list` naming unreadable entries). A tool's answer returns the ids it found. 5e-1 also takes the last review's notes (`review-5d2-2.json`'s N1–N3: a second Ctrl-C, a log write that fails too, a core test of `jobFailed`). Each reviewed per commit; a full run after 5f. **Left for unit 6:** the unit 4 plan's last section; [AGENT-23]'s section-with-another-field refusal; the 2025 session route; a guard of its own for the agent's operations (5a review F1). B-246 before the rollout.
2. **0.10.2** on the iPhone and the Mac together, then the announcement (the owner, 2026-12-04); the owner sets his Logbook to *Flat* (ADR 245). Screenshots: `docs/runbooks.md`.
3. **The teardown fault (B-237):** the owner decides whether the full run records what Vitest hears at teardown.
4. **The owner:** tries build 2553 (the header, the quick filter's bar); *Count in sidebar* for his Cinnabar view (ADR 248); the click guard's lines, on or off (B-238).
5. **The quickstart video's narration (B-235)**, then the website, then the "Why Cinnabar" video.

**Due, held by the owner's rule:** a scoped review and `perf:sweep`.

**Later:** background wakes from *Diagnostics* (ADR 231); the stall's trigger (ADR 224); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158; ADR 247 when the owner decides; Windows and Linux desktop apps (B-226), not alongside Phase 8.

## Waiting on the owner

- Whether to cap `arch:check`'s ESLint threads by free memory: 25 GB at 10 threads (50 s), 12.5 GB at 4 (115 s), measured 2026-12-07.
- ADR 247 (proposed): whether and when.
- OQ-36 (raised by the owner, 2026-12-07): whether a task holding a value this version can't read says it needs attention; recommended (b), designed with rendered options before an ADR.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
