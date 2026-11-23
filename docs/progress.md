# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-22, the hundred-and-sixteenth session (its end)._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D180); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** web and TestFlight build 2090 at 90b9ebe; the Mac app at b8fd550; the relay on Evolu 8.27.2. Next numbers: D180, B-190, R-523, OQ-35, ADR 225. Everything pushed is deployed but the Mac app.
**Full runs:** 90b9ebe's passed (10.6 min): the last code. A scoped review and `perf:sweep` are due (17 product commits).
1. **Background wakes (ADR 208's second amendment), in build 2071:** on the owner's iPhone since 2026-11-22, the log cleared then; the owner sends it in a few days. Then decide: sync started at once on a wake, or push wakes (ADR 213) before the launch. The website's sidebar docs (686fba6): **remind the owner to review them before the site goes live.**
1x. **ADR 223, built (2080); its amendment's complete measure in build 2090:** the owner's 08:45 "Working…" was `Plan reminders as notifications are allowed now` (15.1 s); the next build's lines name what it waited on. Then decide ADR 224 (proposed: the OS's calls out of the queue). ADR 225 (the morning summary is Today's list; a switch per device), accepted 2026-11-23, to build after that build.
1y. **The filter language before launch** (`docs/reviews/2026-11-22-filter-language-review.md`, every recommendation taken): (a)–(c) done (ADR 222, ADR 221, [FILT-28]); next (d) one case rule (keywords, options, tags, text; Unicode); (e) messages for other apps' words (`p1`, `no date`, `@home`, `overdue`) and "did you mean"; (f) the Builder's missing fields (`parent`, `do_time`, `depth`, `open_child_count`, any other in the catalogue); (g) the review's eight spec/Help disagreements. No new screen. After launch: title-or-notes, tag hierarchy, grouping by tag, `parent:"X"`.
1a. **ADR 215's comment rule, now ADR 218 is done** (as amended 2026-11-22): its detector and ESLint rule (history-refs.ts in scripts/arch, with its test) are **parked in `git stash`** ("ADR 215 history-refs, parked during ADR 218"; untracked, they failed `verify:fast`; formatted by Prettier at the owner's word): `git stash pop`, then wire them into `eslint.arch.config.js` in the same unit as the removal pass, so no baseline rises (about 3,000 references; where one is a comment's only reason, write the reason in). Then the targeted pass over the write paths, sync and the queue; then the fresh read.
1b. **ADR 219 (the Mac app updates itself), accepted 2026-11-22, after ADR 215, with the owner at the Mac** (keys, notarization, the repository public first); first unit, the signed and notarized release build.
1d. **ADR 213 (push wakes) and 214 (sealed reminders):** proposed, the owner to choose (after the launch); 213's gate is the wake log's week. ADR 217's two review notes (`retryOf`/`retryArgs` twice; `runJudgedStep`'s quiet cases untested) go with its next change.
1f. **Before the launch:** take *Background wakes* (the log, *Copy*, *Clear*) off Settings; decide whether the phone keeps the log quietly, reachable only from a hidden command (ADR 208 decision 13).
1e. **The website:** **the owner sets up Cloudflare Email Routing for support@**. At the launch: What's new's entry gets the version and date; the screenshots, the download and App Store links; updates after ADR 219. B-183 before the privacy page is final.
2. **At the Mac, the owner's:** the Save dialog of *Export* in the rebuilt Mac app ([UI-91]); the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3a. **ADR 212** left from the third user test: B-177, B-178's second half, B-179, B-180; smaller B-161–B-164, B-172–B-174.
4. **Phase 7** (ADR 207's *As built*): the owner's week on the native apps (Q125) and the hand checks in `docs/runbooks.md`; B-158 to watch; then B-152.
- `format:check` needs `cargo`/`rustfmt` on the PATH wherever `verify:fast` runs: check the VPS.
- `caffeinate -dims` at a start. A budget missed under load is the runner's to retry (ADR 217); an UNMEASURED one is measured again on a quiet machine.

**How each unit goes:** `docs/process.md` (spec or ADR first; `verify:fast`; commit, a `Sweep:` for a class; a fresh reviewer; `review:record` before the next commit; push; the full run about every 6 units).

## Waiting on the owner

- **The real account on the native iPhone app** (Join from the installed web app, by the copied text), then ADR 208's wakes over the next days (*Background wakes*; a reminder added elsewhere arriving with the app in the background); the Mac app rebuilt at the Mac, its Save dialog tried ([UI-91]).

## Also due

- Small backlog items (B-10, B-17, B-21–B-23, B-28) when their code is touched.

## Machines

How to resume on the Mac or the VPS, the remote, the relay's owners and the standing decisions: `docs/runbooks.md` (*Machines and standing decisions*).
