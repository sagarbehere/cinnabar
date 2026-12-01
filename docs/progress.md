# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-01, the hundred-and-thirty-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the Mac app 0.9.0 (v0.9.0 at 16f3ab1); the web app and TestFlight build 2458 at 5de5b32; the relay on Evolu 8.27.2. **Next numbers:** D192, B-237, R-625, Q151, OQ-36, ADR 243, UI-120. **Full run:** none passed since 5de5b32 (2856b7e's was stopped by low memory while Finzytrack's checks loaded the Mac): run one when the load is low; the web deploy and the session's end wait for it. A scoped review is due, after the week of use (the owner, 2026-11-26).

**In order:**
1. **ADR 242's adjustments (B-236, the owner's yes, 2026-12-01):** walk every case on paper and show the owner first, then build: ticks in a quick run leave together, the guard's timing outside the queue and capped, the swipe, the guard in watch-only mode for a week.
2. **The web app** at a commit with a passed full run (Quick find's placement, notifications, the click guard).
3. **The quickstart video's narration unit (B-235)**; then the video on the website, then the "Why Cinnabar" video.
4. **The Mac release 0.10.0**, when the owner says (his further feedback first): `APP_VERSION`, the CHANGELOG's section, a full run, `release:mac` at the Mac's desktop, the data check, `--publish`, the banner tested from a 0.9.0 copy; then TestFlight and the web app of the same commit. On the iPhone then: the morning summary opening Today, a tap not swallowed.
5. **Phase 7's week on the iPhone** (from 2026-11-26, ends 2026-12-03 at the earliest with no data loss; ADR 207's *As built*); the iPad's hand checks.
6. **Launch** (`~/cinnabar-launch/launch-checklist.md`): the website is live (2026-11-30); the App Store submission after the week (manual release, screenshots, the scoped review first); then the links and the announcement. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`); background wakes from the owner's *Diagnostics* (ADR 231); the stall's trigger (ADR 224); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch; a free public relay (the owner asked 2026-12-01: the VPS relay with per-owner quotas before any Cloudflare port, and its place beside paid hosted sync).

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- The signing keys (`.p12`, `.p8`) into Bitwarden.
- At the Mac: ADR 233's Mac hand check (its amendment 2: locked two minutes, a "Shown again" line on the console); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
