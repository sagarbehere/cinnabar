# 121. Testing calibrated to what it catches: no second whole suite before a commit, a full run per batch, a second review only after a code fix

- Status: **accepted (by owner, 2026-10-16, in conversation)**: decisions 1–4 as proposed, each asked with its question; the owner kept ADR 065 as it is (every finding of the newest review is done before the next periodic review), so this ADR doesn't change it.; superseded by ADR 134 (the process is in `docs/process.md`) Decision 2 amended 2026-10-20 (by owner, in conversation: about every 6 units).; amended by ADR 205 (verify:fast runs no end-to-end test at all)
- Date: 2026-10-16
- Amends: ADR 042 (what runs before a commit, and when the full run runs), ADR 047 (when a review needs a second pass)

## Context

The owner asked (2026-10-16) whether the checks built since the 2026-10-01 review cost more than they catch. `npm run test:report` over 30 days, and `git log`:
- **verify:fast** ran 458 times; 352 of them (77%) chose the whole suite (ADR 042: "everything when more than 50% is chosen", and any shared helper or seed file), so it ran every end-to-end test in Chromium and the snapshots, the same tests the full run repeated minutes later. Runs that chose some tests: median 59 s; runs that chose all: 3–5 min. Escapes in the period: 2, one a false record.
- **The full run** ran 197 times (median 8.8 min now): 14 failures, a few of them real bugs (a WebKit-only failure, a gap in the SQL refusal), the rest flaky tests. While one runs, nothing else on the machine may run tests (ADR 065, ADR 085), so a full run after every push stops work for its length.
- **Reviews before a push:** 299 passes for 185 units; 95 of 394 commits fixed a review's finding, among them data-loss bugs. The check that finds the most. But about 40% of passes are second passes, many after fixing only notes.

The cheap checks (the type checker, `arch:check`'s ownership signatures and ratchet, the spec and docs checks, the unit tests) are what stop the 2026-10-01 review's main problem, a concept copied instead of owned, and they cost about two minutes together (`verify:quick`, measured 129 s on 2026-10-16: the type checks, lint, `arch:check`; the unit tests themselves take about 5 s).

## Decision

1. **verify:fast never runs the whole suite.** When the chooser picks everything, verify:fast runs the checks and all unit tests and leaves the end-to-end tests and the snapshots to the full run, saying so. A precise choice (some tests, and the snapshots when a story can see the change) still runs. The chooser and its map are unchanged, so a failure in the full run of a test it did choose stays a failure, and one it missed stays an ESCAPE; a snapshot failure after a whole-suite choice is no escape, since the snapshots were left to the full run on purpose (`checkEscapes`, `scripts/test-impact/analysis.ts`, review F1 of `684531e`).
2. **The full run comes per batch, not per push.** `npm run verify:commit` runs after every 2–4 units of work that changed product code, and always before a session ends (unchanged: a session ends only when a full run has passed on its last commit that changed more than `docs/`). Each unit is still committed separately and pushed after its review, so a failure in a batch's full run can be bisected by commit.
3. **A second review pass only after a code fix.** A blocker or a should-fix that was fixed in code gets a second pass on the new diff, as now. A note is fixed in the next unit of work, whose review sees it, or answered with a `review-deferred:` line; it doesn't start another pass. The `pre-push` gate is unchanged: the recorded review must match the pushed diff, so a note's fix never rides on an earlier pass.
4. **Less paperwork per unit.** A guidance-log entry only for an issue that teaches something about a class of mistake (a bug, a should-fix finding, an escape, a check that misfired); a review note fixed or answered in its commit message needs none. `docs/progress.md` is updated at the end of a session, not during it.


### Amended (2026-10-20, by owner, in conversation)

Decision 2's batch is about 6 units of product code, not 2–4; a risky unit (start-up, sync, the queue, behaviour only the end-to-end tests cover) still gets one at once, and every session still ends on one. Measured: the four full runs of 2026-10-19 and 2026-10-20 (`ba4b89b`, `8508457`, `0d26d53`, `6db9e65`) passed first time; the catches of the two weeks before were in tests (stale end-to-end selectors, missing `await`s the type-aware lint found), once in product code. The owner: "I'm a bit tired of doing a full run too frequently.. it slows down development."

## Where this lives

- `scripts/test-impact/choose.ts`: `fastSteps(choice)`, what verify:fast runs for a choice; its test in `scripts/test-impact/choose.test.ts`. `scripts/verify-fast.ts` only wires it. `checkEscapes` (`scripts/test-impact/analysis.ts`) knows a whole-suite choice ran no snapshots on purpose; its test in `scripts/test-impact/analysis.test.ts`.
- CLAUDE.md's tiers paragraph (decision 2) and rule 7 (decision 4); `docs/reviews/commit-review.md` steps 4 and 7 (decisions 3 and 4).
- ADR 042's mechanisms otherwise stand (the map, the chooser, the escape analysis), and ADR 054's commit gate (a commit needs a verify:fast pass on its tree).

## Sync impact

None.

## Consequences

- A commit costs about two minutes of checks instead of 3–5 minutes when the chooser picks everything; a precise end-to-end choice still runs before it.
- A failure the whole suite would catch is found at the batch's full run, up to four units later, not before the commit. The commits between are bisectable, and the review still reads each unit before it is pushed.
- Fewer review passes: notes no longer cost one.

## Revisit if

A batch's full run fails often enough that finding the cause costs more than the minutes saved (then a shorter batch), or an escape shows a class the precise choice keeps missing (then a fix in `choose.ts`, as ADR 042 says).
