# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-11-30, the hundred-and-thirty-first session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); the owner's real account runs on the native iPhone app. |
| 8 — the agent | Decided, not started (ADR 196). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** the Mac app 0.9.0 (GitHub release v0.9.0 at 16f3ab1); the web app and TestFlight build 2458 at 5de5b32 (a Mac debug build too); the relay on Evolu 8.27.2. **Next numbers:** D192, B-235, R-625, Q151, OQ-36, ADR 243, UI-120. **Full run:** 5de5b32's passed (11.0 min). A scoped review is due (17 product commits), after the week of use (the owner, 2026-11-26).

**In order** (the owner, 2026-11-29):
0. **The quickstart video**: the voice is Tom (Enhanced) (the owner, 2026-11-30, over Ava and Susan; paragraph or sentence makes no difference); the accepted render is `~/cinnabar-launch/video/out/quickstart-captioned.mp4` (2:22.9). Next, a unit of its own (the owner's yes, 2026-11-29/30): **narration as whole-script audio plus word timings**, replacing `--voice`/`--reading`: any source (his recording, a macOS voice reading the script as one paragraph, ElevenLabs, Sarvam) gives one audio file; timings from the service when it sends them (ElevenLabs' per-character timestamps, used directly), else local forced alignment (a new tool, e.g. whisper.cpp: his yes) against the known script, which also reports a skipped or misread sentence; actions placed at their words' times; the reader's gaps kept, `PACING`'s pauses minimums, silence added at a sentence's end only where the picture needs it; the engine kept apart from Cinnabar (an app adapter: start, demo data, script, look) for a later move to its own package once Finzytrack needs it, not before. Existing tools (Argo, playwright-recast) not adopted (the owner). Then the video on the website (Quick start, home); the "Why Cinnabar" video (`~/cinnabar-launch/video/storyboards.md`).
0a. **The Mac release 0.10.0**, when the owner says (2026-11-30: no build until his further feedback is in; B-231 dropped for the Install page's update steps, which the banner's *Download* now opens, so the website goes live first): `APP_VERSION` → 0.10.0 and the CHANGELOG's section, a full run, `release:mac` at the Mac's desktop, the data check, `--publish`; the update banner tested from a 0.9.0 copy once the website is live (it reads `cinnabar.app/mac/latest.json`); then TestFlight and the web app of the same commit.
0b. **The website is live** at cinnabar.app (2026-11-30): the Pages project `cinnabar-website`, deployed from GitHub on every push to `main`; www forwards to it; the hosted-sync sign-up on (database `cinnabar-signups`, Turnstile; tested and emptied); DMARC added and checked. Its copy rewritten for a non-technical reader (the website's `CLAUDE.md` rule 3). The quickstart video goes on it when ready.
1. **Build 2458 on the iPhone** (5de5b32: the design system, Help as Settings, About, ADR 238, US English): the owner's look, and the iPad's hand checks (`docs/runbooks.md`) this build skipped.
2. **Phase 7's week on the iPhone: started 2026-11-26**, ends 2026-12-03 at the earliest with no data loss; its record in ADR 207's *As built* ; the iPad's hand checks once. The scoped review of 2026-11-29 (R-603–R-624): all fixed; build 2446 and the web app carry them and ADR 237.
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
