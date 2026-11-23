# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-23, the hundred-and-twentieth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D183); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** web and TestFlight build 2125 at b3316c2; the Mac app at 1d9a87d; the relay on Evolu 8.27.2. Next numbers: D184, B-195, R-536, OQ-35, ADR 230. **Pushed, not deployed:** ADR 229's words, the forward swipe (D67's second amendment), R-531, the Settings × and keys (to 6d7fd70).
**Full runs:** 3762b2e's passed but for the Toast story's snapshot, re-recorded in 6d7fd70 (`npm run visual` passed); nothing due. Scoped review 3 (to ce0ea96): R-531 done; R-532–R-535 open, minor, one unit.
1. **Background wakes (ADR 208):** no wake in a day on 2026-11-23; keep collecting, then sync at once on a wake or push wakes (ADR 213) before the launch. **Remind the owner: the site's sidebar docs before it goes live.**
1x. **Slow unlocks: ADR 224 rewritten, proposed, for the owner to accept.** Build 2125's line (21:52): the worker ran the probe 4.0 s late, the page not paused, only `transportReplaced` (Sleep) between; then two `_ui` reads 15 s. Not iOS's calls, not sync work (none logged); likeliest WebKit's MessagePort delivery via its Network Process. On acceptance: the diagnostics build (two echoes, stamped reads, Evolu's events per Busy job), then the fix where it shows.
1z. **ADR 225 built** (build 2102): the owner checks the next morning's summary on the iPhone and the Mac.
1w. **ADR 226 in TestFlight build 2118** (User Timing on every job and step; the web view inspectable from Safari, iOS 16.4+; `setInspectable` is in the binary): the owner records Safari → Develop → the iPhone → Cinnabar → Timelines through a slow unlock. Off at the launch (decision 4).
1v. **The website** (`~/experiments/cinnabar-website`): the owner's reviews of 2026-11-23 are in and pushed; every screenshot made by script (`demo-shots.mjs`, `account-shots.mjs`).
1y. **The filter language, after launch:** title-or-notes, tag hierarchy, grouping by tag, `parent:"X"`, Unicode case (ADR 227 decision 4).
1a. **ADR 215's comment rule: on, as a ratchet** (the owner, 2026-11-23: the amendment of that day): `eslint/cinnabar/history-reference` counted per file by `arch:check` from 3,809 references; no removal sweep, a reference goes when its comment is touched. Later, each its own choice: a scripted pass over pure decoration, the targeted pass (write paths, sync, the queue), the fresh read. The stash's "ADR 215 history-refs" entry is dropped (its detector committed; its tracked part was ADR 218 work in progress, all of it in HEAD; `git stash apply ef19181826` while git keeps it).
1b. **ADR 219 (the Mac app updates itself), accepted, with the owner at the Mac** (keys, notarization, the repository public first). **Needed before the website goes live:** its home page says every version keeps itself current, and its FAQ that the Mac app updates itself (the owner, 2026-11-23).
1c. **ADR 228 (a view's icon, chosen by the person): proposed**, for the owner to accept; after the launch-critical items, one or two units.
1d. **ADR 213 (push wakes), 214 (sealed reminders):** proposed, after the launch. ADR 217's two review notes go with its next change.
1f. **Before the launch:** *Diagnostics* off Settings, or reachable only from a hidden command (ADR 208 decision 13).
1e. **The website:** the owner sets up Cloudflare Email Routing for support@; at the launch: What's new's version and date, screenshots, download and App Store links; B-183 before the privacy page is final.
2. **At the Mac, the owner's:** the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3a. **The third user test's leftovers:** B-180; B-162 (with B-172's and B-177's tints, which copies of a task in several groups are marked) and B-163 the owner to say; B-173, B-174. With R-532–R-535: the note of review 8 on d1cbba6 (task-options.test restores the trashed task and reads its [DATA-12] value).
4. **Phase 7** (ADR 207's *As built*): the owner's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`; B-158 to watch; then B-152.
- `format:check` needs `cargo`/`rustfmt` on the PATH wherever `verify:fast` runs: check the VPS.
- `caffeinate -dims` at a start. A budget missed under load is the runner's to retry (ADR 217); an UNMEASURED one is measured again on a quiet machine.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app); the Mac app rebuilt at the Mac, its Save dialog ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
