# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-09, the hundred-and-forty-eighth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Started by the owner 2026-12-06** ("no reason to hold off"), to ADR 250's build order; `docs/status.json` is `{"phase": 8}`. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.11.0 at 10d7e3e (the Mac app on GitHub; TestFlight build 2758, for the App Store, 2026-12-09); the web app at b449c45 (2026-12-04); the relay on Evolu 8.27.2. **Next numbers:** D218, AGENT-47, DATA-69, B-256, R-719, Q164, OQ-39, ADR 255, UI-120.

**When the owner says the App Store has 0.11.0 live:** check the deployed page; write the mark under *Every app on* in `docs/runbooks.md` (`- Every native app on 0.11.0 (build 2758): <date>, the App Store's live, by the owner`); then the web deploy (`npm run deploy:web -- --project cinnabar-webapp --relay wss://sync.cinnabar.app`, the owner's) from the commit after 598b92e's full run, and its deploy-log line. `deploy:web` asks `--stored-forms-checked` for a changed owner of stored forms since the mark, and for every deploy before it.

**In order:**
1. **ADR 254** (`docs/reviews/2026-12-09-adr254-plan.md` as revised, D217): units 1–2 built (the mark; `deploy:web`'s guard), their review's fixes awaiting a follow-up pass; then unit 3 (the Mac-only path), unit 4 (the Mac's *Check for updates*, [UI-81] first; it starts the check once the account is open, B2). Before the next native release. A full run after the four.
2. **Phase 8 (ADR 250's build order):** units 1–7 done; ADR 253's units 1–4 done. **Next:** unit 8 by `docs/runbooks.md`'s gates (plan: `docs/reviews/2026-12-09-unit-8-plan.md`), after 0.11.0. **Before the real account:** the week's blocking findings. **Before the downloads go public:** B-254 (the website's page), the review's list (R-653, R-657, R-660: ARM64 once by hand (UTM); R-661, R-662, R-663 with R-664, R-693); the website's `/agent/latest.json` line at the first `release:agent`. B-249 at the rollout. A scoped review is due and waits, with `perf:sweep`, until the review's findings are done (the owner, 2026-11-26).
3. **0.11.0:** in App Store review (build 2758); once live, the steps above, then the announcement (the owner, 2026-12-04); the owner sets his Logbook to *Flat* (ADR 245).
4. **B-237:** the owner decides on the teardown fault.
5. **The owner:** tries build 2758; *Count in sidebar* for his Cinnabar view (ADR 248); the click guard's lines (B-238).
6. **The quickstart video's narration (B-235)**, the website, the "Why" video.

**Later:** background wakes (ADR 231); the stall's trigger (ADR 224); ADR 213; ADR 247 when the owner decides; desktop apps for Windows and Linux (B-226), not alongside Phase 8; the rest in `docs/backlog.md`.

## Waiting on the owner

- Whether to cap `arch:check`'s ESLint threads by free memory: 25 GB at 10 threads (50 s), 12.5 GB at 4 (115 s), measured 2026-12-07.
- ADR 247 (proposed): whether and when.
- OQ-36 (raised by the owner, 2026-12-07): whether a task holding a value this version can't read says it needs attention; recommended (b), designed with rendered options before an ADR.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
