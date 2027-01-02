# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, findings in their ADRs, deploys and standing facts in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in; when it trips, remove whole kinds (done, findings, standing facts) until it is under about 4.5 KB, never trim to just under the cap.

_Last updated: 2027-01-02, dates at the start of quick entry (ADR 268), the long text box, the website's guides._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–7 | Done; Phase 7's exit recorded 2026-12-04 by the owner (ADR 207's *As built*). |
| 8 — the agent | **Exit passed 2026-12-27** (ADR 250's *As built*); `docs/status.json` stays `{"phase": 8}` until the owner defines what comes next. |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md`; an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** 0.12.0 at ca269a0 on the App Store (build 2987, live 2026-12-27) and the Mac (GitHub); the web app at 0af5185 (2027-01-02, ahead of the apps: ADR 268, the long text box); 0.13.0 at d4aeb48 (2026-12-30): TestFlight build 3050 (the owner's iPhone, not submitted; the App Store's 0.13.0 waits for more to ship with it), the Mac files built but not published (ADR 254 decision 1; the owner's data check, then his Mac alone); the relay at 1ca294c (2026-12-31: Node 24.24.0, `ws` 8.23.4, Evolu 8.27.2); the agent 0.1.1 (`agent-v0.1.1`, built at 54f2387, 2026-12-27), its feed on the website. **Next numbers:** D223, AGENT-50, DATA-70, B-293, R-746, Q164, OQ-40, ADR 269, UI-125, CMD-65, FILT-32.

**The launch is dropped** (the owner, 2026-12-29, after r/selfhosted removed the post): no planned posts; the owner and his wife use Cinnabar, and he may post on Reddit when a chance fits, or try again later. The drafts stay in `~/cinnabar-launch/posts/`.

**In order:**
1. **`perf:browser` on a quiet Mac**: 0af5185's full run passed all else (2027-01-02). First check `fseventsd`'s memory (over about 4 GB, the owner runs `sudo killall fseventsd`). Then the scoped review that is due (11 product commits), with `perf:sweep`, and the agent 0.1.2, for the Node it carries: 0.1.1's 24.21.0 missed three security releases.
2. **The website's local branches** (`~/experiments/cinnabar-website`; each push to `main` is live; held by the owner, 2027-01-02): `guides` (the Guides section; its goals guide waits for the owner's own two-week trial, to about 2027-01-16); with the native apps' next release, `dates-at-the-start` (the quick entry page, ADR 268) and `prompt-property` (on `guides`: the prompts guide with a *Long text* property).
3. **The quickstart video's narration (B-235)**, the "Why" video (its phone-beside-Mac compositing also gives the social cut a sync beat).

**Later:** OQ-36's (b) (rendered options, a critique, an ADR; it waited on the launch posts); background wakes (ADR 231); the stall's trigger (ADR 224); ADR 213; ADR 247 is parked until the owner revives it; native apps for Windows and Linux (B-226) and Android (B-225), only if enough people ask (the website's FAQ, by email); the rest in `docs/backlog.md`.

## Waiting on the owner

- The WebKit report and the Evolu issue (`~/cinnabar-webkit-report/`): one sleep with `repro.html`, then posting both.
- At the Mac or on a device, when they happen: a page whose process WebKit ends coming back by itself (ADR 243); a slow job's line, a click guard line, a slow return after a short hide (ADR 242's amendment decision 5, ADR 243 decision 5); the cleared-storage screen's buttons on the Simulator.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
