# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-28, the hundred-and-twenty-ninth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the web app and TestFlight build 2376 at 47d3e4e (after its full run passed); the Mac app at ca7639d (Help as Settings, its area scrolling, [UI-60]; About's way back and the exception's word, [UI-117]; in the next TestFlight build too); the relay on Evolu 8.27.2. **Next numbers:** D190, B-231, R-603, Q151, OQ-36, ADR 237, UI-118. **Full run:** 47d3e4e's passed (10.1 min).

**In order** (the owner, 2026-11-28):
0. **Now: the website review, section by section** (`~/cinnabar-launch/website-review-2026-11-28.md`, a fresh editor's read of every page; its top 10 at the end). The owner reads a section, comments, Claude fixes it as one website commit (pushed; the site doesn't deploy on a push). Order: Organization first (the sidebar's groups, the drop rules into Filters and views, tags' place), then Redundancy (one home per repeated explanation, in the new structure), then Writing, Accuracy and Weaknesses in any order. Check each against the app's spec before changing a claim. The local site: `npm run dev` in `~/experiments/cinnabar-website` (http://localhost:4321; never clear `.astro` under a running dev server).
1. **The next TestFlight build** (at the owner's word; a full run first: product commits since 47d3e4e): Help laid out as Settings, its area scrolling, About's "‹ About" and "exception" ([UI-60], [UI-117]), the start line's build number from `CFBundleVersion` ([UI-113]).
2. **Phase 7's week on the iPhone: started 2026-11-26**, ends 2026-12-03 at the earliest with no data loss; its record in ADR 207's *As built* (the cold-start wake and 33 wakes up to date on 2376, 2026-11-28). The iPad's hand checks once. The scoped review and `npm run perf:sweep` (due: 40+ product commits) wait for the owner's word. B-221 when the owner map is next touched.
3. **Launch, in stages** (`~/cinnabar-launch/launch-checklist.md`): the repository public (done 2026-11-28; vulnerability reporting on; the runbook's tailnet address stays, the owner); the website live after support@ forwards (the owner, 2026-11-29; its store and Mac links read "coming soon", hosted sync's sign-up off: `wrangler.toml`'s database block commented out; Claude can run the Pages deploy, the owner attaches cinnabar.app); the App Store submission after the week (manual release); then the links and the announcement; the Mac's signed `.dmg` after (B-224; the owner's signing keys into Bitwarden first). Nothing published without the owner's yes.

**Then:** Phase 7's exit (`docs/phases.md`: the iPhone's week, the iPad's hand checks); background wakes from the owner's *Diagnostics* (ADR 231's measure: wakes with a time limit); the stall's trigger (ADR 224's open question); ADR 213 if wakes rarely end up to date; B-173, B-174; B-158 to watch. Before the website goes live: the Mac's direct download (B-224) and the site's download page.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- Cloudflare Email Routing for support@ (planned 2026-11-29); the signing keys (`.p12`, `.p8`) into Bitwarden.
- The website review's comments, section by section.
- At the Mac (the Save dialog for export, [UI-91], checked by the owner 2026-11-26: works): ADR 233's Mac hand check (its amendment 2: locked two minutes, a "Shown again" line on the console); the cleared-storage screen's buttons on the Simulator.

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
