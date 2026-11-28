# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-29, the hundred-and-thirty-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the Mac app 0.9.0 (GitHub release v0.9.0 at 16f3ab1); the web app and TestFlight build 2376 at 47d3e4e; the relay on Evolu 8.27.2. **Next numbers:** D191, B-232, R-625, Q151, OQ-36, ADR 238, UI-119. **Full run:** 7254c4b's passed (10.7 min).

**In order** (the owner, 2026-11-28):
0. **ADR 237, the design system: built and pushed** (2026-11-28/29; units in its *As built*). The owner looks at it: the real app's screens beside the proposal (`~/cinnabar-launch/design-audit-2026-11-28/built/index.html`) and every changed snapshot (`snapshots/index.html`, `snapshots-fixes/`); anything he dislikes is a follow-up unit. It ships with the next TestFlight build and Mac release.
0a. **The Mac app 0.9.0 is out** (the deploy log): the owner installs it on his wife's Mac; B-231 before 0.9.1; the update check works once the website is live.
1. **The next TestFlight build** at the owner's word (everything since 47d3e4e: Help as Settings, About's way back, the build number line, the update notice code, 0.9.0).
2. **Phase 7's week on the iPhone: started 2026-11-26**, ends 2026-12-03 at the earliest with no data loss; its record in ADR 207's *As built* ; the iPad's hand checks once. The scoped review of 2026-11-29 (R-603–R-624, `docs/reviews/2026-11-29-scoped-review.md`): being fixed; then the next TestFlight build, the web app's deploy and a Mac development build (the owner, 2026-11-29).
3. **Launch, in stages** (`~/cinnabar-launch/launch-checklist.md`): the repository public (done 2026-11-28; vulnerability reporting on; the runbook's tailnet address stays, the owner); the website live at the owner's word, support@ working since 2026-11-29 (its store and Mac links read "coming soon", hosted sync's sign-up off: `wrangler.toml`'s database block commented out; Claude can run the Pages deploy, the owner attaches cinnabar.app); the App Store submission after the week (manual release; screenshots, the scoped review first); then the links and the announcement. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`: the iPhone's week, the iPad's hand checks); background wakes from the owner's *Diagnostics* (ADR 231's measure: wakes with a time limit); the stall's trigger (ADR 224's open question); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- The signing keys (`.p12`, `.p8`) into Bitwarden.
- At the Mac: ADR 233's Mac hand check (its amendment 2: locked two minutes, a "Shown again" line on the console); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
