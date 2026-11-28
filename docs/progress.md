# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-28, the hundred-and-thirtieth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the Mac app 0.9.0 (GitHub release v0.9.0 at 16f3ab1); the web app and TestFlight build 2376 at 47d3e4e; the relay on Evolu 8.27.2. **Next numbers:** D191, B-232, R-603, Q151, OQ-36, ADR 238, UI-118. **Full run:** 096f26a's passed (10.7 min).

**In order** (the owner, 2026-11-28):
0. **Now: a design-system audit, then one fix** (the owner, 2026-11-28). **ADR 237 proposed** (2026-11-28): the audit, its critique and 92 before/after renders in `~/cinnabar-launch/design-audit-2026-11-28/` (`index.html`); waiting on the owner's acceptance and its five questions, then the build's seven units. A designer agent audits the visual system as a whole, before the type fix, since they interlock: type (12 steps, ~20 roles, scaled by `--title-size/15`: headings +17–18 px from 17 to 24, titles +7; ~7 sizes on a Settings screen), spacing (no tokens; ~19 literal px values, several off a 4-px grid), line heights (five literals), font weights (400/500/600 as literals), radii, and the consistency of rows, buttons and screen headers on desktop and phone. It inventories what is in use and proposes one system per part, grounded in Apple's guidelines, with before/after renders (Today, views screen, Settings, details, view editor; 17 and 24; desktop and phone); a critique round; one ADR; the owner accepts; then the build. Settled: sidebar entries at task-title size (as Apple's apps); text scales as iOS does (a few styles, point for point, floor 11 px, rows at body, explanations at footnote, 3–4 sizes a screen). The type review's material and the owner's iPhone screenshot at 19 px: `~/cinnabar-launch/type-review-2026-11-28/`. Not in scope: a usability review (flows, empty states). Also: a parent's count wraps alone on the phone.
0a. **The Mac app 0.9.0 is out** (the deploy log): the owner installs it on his wife's Mac; B-231 before 0.9.1; the update check works once the website is live.
1. **The next TestFlight build** at the owner's word (everything since 47d3e4e: Help as Settings, About's way back, the build number line, the update notice code, 0.9.0).
2. **Phase 7's week on the iPhone: started 2026-11-26**, ends 2026-12-03 at the earliest with no data loss; its record in ADR 207's *As built* ; the iPad's hand checks once. The scoped review and `npm run perf:sweep` (due: 40+ product commits) wait for the owner's word.
3. **Launch, in stages** (`~/cinnabar-launch/launch-checklist.md`): the repository public (done 2026-11-28; vulnerability reporting on; the runbook's tailnet address stays, the owner); the website live after support@ forwards (the owner, 2026-11-29; its store and Mac links read "coming soon", hosted sync's sign-up off: `wrangler.toml`'s database block commented out; Claude can run the Pages deploy, the owner attaches cinnabar.app); the App Store submission after the week (manual release; screenshots, the scoped review first); then the links and the announcement. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`: the iPhone's week, the iPad's hand checks); background wakes from the owner's *Diagnostics* (ADR 231's measure: wakes with a time limit); the stall's trigger (ADR 224's open question); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- Cloudflare Email Routing for support@ (planned 2026-11-29); the signing keys (`.p12`, `.p8`) into Bitwarden.
- At the Mac: ADR 233's Mac hand check (its amendment 2: locked two minutes, a "Shown again" line on the console); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
