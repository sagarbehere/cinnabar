# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2026-12-29, ADR 266 (a drop into a date group sets that day) built._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Exit passed 2026-12-27** (ADR 250's *As built*); `docs/status.json` stays `{"phase": 8}` until the owner defines what comes next. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.12.0 at ca269a0 (the App Store's build 2987, live 2026-12-27; the Mac app on GitHub); the web app at 85fb253 (2026-12-27); the relay on Evolu 8.27.2; the agent 0.1.1 (`agent-v0.1.1`, built at 54f2387, 2026-12-27), its feed on the website. **Next numbers:** D221, AGENT-50, DATA-70, B-289, R-743, Q164, OQ-40, ADR 267, UI-125, CMD-65, FILT-32.

**In order:**
1. **The launch:** the r/selfhosted post was removed by its moderators (2026-12-28: "more focused on Mac and iOS apps than self-hosting"). Next, the owner's choice of 2026-12-28: r/macapps first, with the owner's own post text (the short version at the end of `~/cinnabar-launch/posts/r-selfhosted-draft-1.md`), once he has read its live rules (third-party summaries say one self-promotion post per 30 days, counted even when removed; possibly 10 comment karma in the subreddit first, else the monthly megathread; an `[OS]` title prefix); r/selfhosted again only with a self-hosting-led post, and then best with a tested guide to hosting the web app too (none exists). Show HN after. The success threshold (hosted-sync sign-ups) and a fresh-browser pre-flight are the owner's.
2. **B-237:** the owner decides on the teardown fault.
3. **The quickstart video's narration (B-235)**, the "Why" video (its phone-beside-Mac compositing also gives the social cut a sync beat).

**Later:** the scoped review (ADR 170, due since 9 product commits; held by the owner, 2026-12-28, until after the launch posts); OQ-36's (b), after the launch posts (rendered options, a critique, an ADR); background wakes (ADR 231); the stall's trigger (ADR 224); ADR 213; ADR 247 is parked until the owner revives it; native apps for Windows and Linux (B-226) and Android (B-225), only if enough people ask (the website's FAQ, by email); the rest in `docs/backlog.md`.

## Waiting on the owner

- Whether to cap `arch:check`'s ESLint threads by free memory: 25 GB at 10 threads (50 s), 12.5 GB at 4 (115 s), measured 2026-12-07.
- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
