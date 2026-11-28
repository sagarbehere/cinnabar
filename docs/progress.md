# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-26, the hundred-and-twenty-ninth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the web app and TestFlight build 2376 at 47d3e4e (after its full run passed); the Mac app at ca7639d (Help as Settings, its area scrolling, [UI-60]; About's way back and the exception's word, [UI-117]; in the next TestFlight build too); the relay on Evolu 8.27.2. **Next numbers:** D190, B-230, R-603, Q151, OQ-36, ADR 237, UI-118. **Full run:** 47d3e4e's passed (10.1 min).

**In order** (the owner, 2026-11-26):
0. **On build 2376 and the new Mac app** (2026-11-27): a reminder seen stays in Notification Center later the same day, on both (D189).
1. **The owner's checks on build 2359** (done: *Support* opens Mail, Join's scanner, the export with its sheet and toast, B-218, a reminder and its tap): ADR 236's other checks (a day of background wakes in *Diagnostics*, an unlock after a while away); and from build 2277 on (B-210, Q149), whether *Diagnostics* show the reload acting at a stuck unlock.
2. **Phase 7's week on the iPhone: started 2026-11-26** (the owner), ends 2026-12-03 at the earliest with no data loss; each day and anything found in ADR 207's *As built*; a loss restarts it. With it the iPhone's hand checks (Join's scanner among them) on build 2359 (R-550). **The 2026-11-25 review's other open finding:** launch-bound after the owner's yes on `~/cinnabar-launch/`: R-551 (ADR 219). The scoped review and `npm run perf:sweep` (due: 34 product commits) stay deferred until the owner says (2026-11-26). B-221 (docs:check's shared bare names) when the owner map is next touched. The website's repository is pushed (2026-11-27; it doesn't deploy on a push yet, the owner).
3. **Launch, in stages** (the owner, 2026-11-27; `~/cinnabar-launch/launch-checklist.md`): the repository public (done 2026-11-28; private vulnerability reporting still to turn on), the website live (its store links read "coming soon" until set; the owner deploys after support@ forwards), the App Store submission after the week (manual release), then the links and the announcement; the Mac `.dmg` after. **Launch prep, the owner's turn:** the checklist and drafts in `~/cinnabar-launch/` (App Store texts and privacy answers, the website's privacy and support additions, B-209). Done 2026-11-27: the website's privacy and support edits (website 5127bda, pushed, not deployed) and the repository audit (the history clean of secrets; one choice left to the owner, in the checklist: the relay's tailnet address in `docs/runbooks.md`). Claude's items after the owner's yes: the Mac (B-224, ADR 219's amendment, the owner 2026-11-27): first the direct, signed `.dmg` with an update notice, enough for the launch; then the Mac App Store or the self-updater, in the owner's order. Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`: the iPhone's week, the iPad's hand checks); background wakes from the owner's *Diagnostics* (ADR 231's measure: wakes with a time limit); the stall's trigger (ADR 224's open question); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch. Before the website goes live: the Mac's direct download (B-224) and the site's download page.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- Cloudflare Email Routing for support@.
- At the Mac (the Save dialog for export, [UI-91], checked by the owner 2026-11-26: works): ADR 233's Mac hand check (its amendment 2: locked two minutes, a "Shown again" line on the console); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
