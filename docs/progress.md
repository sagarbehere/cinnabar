# Progress and handoff

Where things stand and what to do next: a new session reads this to answer "where were we?". It holds only what is true now and what comes next, never what was done (ADR 134 decision 10): a session rewrites *Next*, dropping what it finished; history is in `git log`, deploys in `docs/runbooks.md`. Its cap (6 KB, `docs:check`) is the sign that history crept back in.

_Last updated: 2026-11-22, the hundred-and-fourteenth session._

## Where we are

| Phase (ADR 136) | State |
|---|---|
| 0–6 | Done; Phase 6's exit recorded 2026-11-19 by the owner (`docs/status.json` = `{"phase": 7}`). |
| **7 — a native iOS and iPadOS build** | **In progress** (ADR 207, 208, 211); TestFlight build 1879 on the owner's iPhone; the owner's real account moves to it after Phase 6's exit. |
| 8 — the agent | Decided, not started (ADR 196; its plan below). |

**Working under the owner's delegation** (2026-10-20): choices not settled by `docs/reviews/2026-10-20-decisions.md` go in `docs/reviews/2026-10-20-delegated-decisions.md` (next D176); an ADR under it says "accepted (by owner's delegation, 2026-10-20)". Stop for anything destructive or outward-facing, and for the owner's checks.

## Next

**Deployed:** web and TestFlight build 2021 at 1df2e3d (2026-11-22: ADR 212, ADR 216, the wake log's measured lines, ADR 215's formatting); the Mac app at b8fd550 (2026-11-22, the owner's signed rebuild); the relay on Evolu 8.27.2. Next numbers: D176, B-184, R-519, OQ-35, ADR 220. Pushed since, not deployed: Today's two headings and the ↳'s place (e844207), R-516–R-518's fixes (1f15120).
**Full runs:** 1f15120 (R-516–R-518, ADR 217's load judging) passed whole in 10.2 min, both budgets on the first try; the four [UI-17] countdown SLOWER lines are the known false ones (they wait out the countdown; `test:report`'s "usually 2.5 s" is a report bug to look at).
1. **ADR 218 (arranging the sidebar), accepted 2026-11-22: next, in a fresh session.** Six to seven units, in its order: (a) one position owner for tasks, views and groups (`keysAmong`, `rekeyTwins` generalised) and the group and view operations (`renameSidebarGroup`, `deleteSidebarGroup`, `moveSidebarGroup`, `moveViewToGroup`, `moveView`; `sidebar_group_id` out of `ViewPatch`), with sync and reader tests; (b) the commands, `Target` with a group, the pin-group picker generalised; (c) Settings → Views (groups as items, the two panels, `⌥↑ ⌥↓`); (d) the sidebar's and the phone's menus; (e) drag, one or two units. Spec first in each unit. The website documents groups after.
1a. **ADR 215's comment rule, after ADR 218** (as amended 2026-11-22): the detector and its ESLint rule (history-refs.ts in scripts/arch, with its test) are written, **untracked in the working tree**, not wired: wire them into `eslint.arch.config.js` in the same unit as the removal pass, so no baseline rises (about 3,000 references; where one is a comment's only reason, write the reason in). Then the targeted pass over the write paths, sync and the queue; then the fresh read. Note N1 of 9b6fc7a: a `setTimeout` whose block callback ends `},` with the delay after (no instance): a backlog line.
1b. **ADR 219 (the Mac app updates itself), accepted 2026-11-22, after ADR 215, with the owner at the Mac** (keys, notarization, the repository public first): Apple Silicon only, the update address on the website's domain redirecting to the GitHub release; first unit, the signed and notarized release build.
1c. **ADR 208's wakes:**
1d. **ADR 213 (push wakes) and 214 (sealed reminders):** proposed, the owner to choose (after the launch); 213's gate is the wake log's week. ADR 217's two review notes go with its next change: the Playwright retry rule decided in two places (`retryOf`, `retryArgs`), and `runJudgedStep`'s quiet-failure and never-quiet cases untested.
1e. **The website** (`~/experiments/cinnabar-website`), polished 2026-11-22: the owner gives the support address and the responsible name (`SUPPORT_EMAIL`, `CONTROLLER_NAME`, literal in `site.ts` and the privacy-policy and support pages); the screenshots retaken once, just before the launch; sidebar groups after ADR 218; how the Mac app updates after ADR 219; the download and App Store links at the launch. B-183 (two spec and CHANGELOG disagreements) before the privacy page is final.
2. **At the Mac, the owner's:** the Save dialog of *Export* in the rebuilt Mac app ([UI-91]); the cleared-storage screen's buttons on the Simulator (`docs/runbooks.md`).
3. **Small, with the next code change:** `toast-host.ts`'s header lines 4–5 past 120 columns (rewrap); `syncAtBudget`'s doc comment still names its removed `since` (review F3 of b763502); the template-whitespace guard would flag a line break between a `v-if` element and its `v-else` in text (F2, no instance).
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
