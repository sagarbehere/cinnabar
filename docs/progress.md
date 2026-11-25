# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-24, the hundred-and-twenty-third session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D183); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** TestFlight build 2217 at 9a5492b (everything through 2026-11-24's list); web at b3316c2 (the owner deploys 9a5492b); the Mac app at 1d9a87d; the relay on Evolu 8.27.2. Next numbers: D186, B-200, R-550, OQ-36, ADR 232.
**Full runs:** f474248's passed. Scoped reviews 3 and 4: every finding fixed (R-532–R-544). **Scoped review 2 of 2026-11-24** (`docs/reviews/2026-11-24-scoped-review-2.md`, sweep passed): R-545 debt first (one cause-following error words for app and storage, B-199 with it), then R-546–R-549 minor as one batch. **The owner's question: OQ-35** (a merge import's same-key properties, B-180's cause).
1. **Background wakes (ADR 208):** 2026-11-24 12:06 on build 2171: a wake's page wrote nothing after 0.9 s (no 20 s line) until iOS ended it at 25.6 s: the page paused, not sync slow (a guess); ADR 231 in the next build is the test. Keep collecting, then sync at once on a wake or push wakes (ADR 213) before the launch.
1x. **Slow unlocks, B-195, B-196, first:** ADR 224's amendment (accepted): WebKit's worker run loop after a sleep with a timer pending (bug 301665), frames named; the trigger unknown (the Mac repro hit once in four sleeps). **Build 2217 (installed 20:19):** both SQLite parts failed to set up ("SqliteWasmCompileError", cause dropped; d26dd1b logs it from the next build; a guess: memory); the files-only and port parts measure. **Lead (the owner, 2026-11-25):** stalls rare on the build before 2217 (which build began it unknown): the 250 ms ticker in every Evolu worker, or ADR 230; test the ticker first on the Mac's repro, with and without (ADR 224's note). **Decision 4 (the fix) waits for decision 3's answer** (the owner, 2026-11-24: "A"): the next TestFlight build measures; the owner sends *Diagnostics* after about five slow unlocks; then decision 4's ADR at the trigger found; no sysdiagnose unless the lines are ambiguous. The owner's list of 2026-11-24 is done but B-173 and B-174, which need the iPhone with the next build (B-173 not reproduced in desktop WebKit at 10,000 tasks).
1z. **ADR 225** (build 2102): the morning summary fires on the iPhone (the owner, 2026-11-24); the owner checks the Mac.
1w. **ADR 226 in TestFlight build 2118**: the owner records Safari → Develop → the iPhone → Cinnabar → Timelines through a slow unlock. Off at the launch (decision 4).
1y. **The filter language, after launch:** title-or-notes, tag hierarchy, grouping by tag, `parent:"X"`, Unicode case (ADR 227 decision 4).
1a. **ADR 215's comment rule: on, as a ratchet** (the owner, 2026-11-23: the amendment of that day): `eslint/cinnabar/history-reference` counted per file by `arch:check` from 3,809 references; no removal sweep, a reference goes when its comment is touched.
1b. **ADR 219 (the Mac app updates itself), accepted, with the owner at the Mac** (keys, notarization, the repository public first). **Needed before the website goes live:** its home page says every version keeps itself current, and its FAQ that the Mac app updates itself (the owner, 2026-11-23).
1d. **ADR 213 (push wakes), 214 (sealed reminders):** proposed, after the launch. ADR 217's two review notes go with its next change.
1f. **Before the launch:** *Diagnostics* off Settings, or reachable only from a hidden command (ADR 208 decision 13).
1e. **The website:** the owner sets up Cloudflare Email Routing for support@; at the launch: What's new's version and date, screenshots, download and App Store links; B-183 before the privacy page is final.
2. **At the Mac, the owner's:** the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3a. **The third user test's leftovers:** ADR 212's decisions 15–17 built; B-173, B-174 on the iPhone; B-180's cause found (OQ-35).
4. **Phase 7** (ADR 207's *As built*): the owner's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`; B-158 to watch; then B-152.
- `format:check` needs `cargo`/`rustfmt` on the PATH wherever `verify:fast` runs: check the VPS.
- The Mac stays awake while a Claude Code session is open (user hooks, `~/.claude/scripts/awake.sh`; the owner, 2026-11-24): no bare `caffeinate`. A budget missed under load is the runner's to retry (ADR 217); an UNMEASURED one is measured again on a quiet machine.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app); the Mac app rebuilt at the Mac, its Save dialog ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
