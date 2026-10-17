# 070. A review is recorded only for the commit it read; a test that never started isn't counted

- Status: accepted (by owner, 2026-10-11, in conversation: both proposals of the guidance log, the second with the zero-duration rule instead of naming one run); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-11
- Amends: ADR 047 (what a recorded review must say), ADR 042 (what counts as an escape or a flaky test)

## Context

Twice on 2026-10-11 the reviewer was started in the same step as the commit it was meant to review (guidance log, R-06 entry). Nothing checked which commit a recorded review had read, so a review of the tree before a commit could have been recorded for the commit after it.

The full run of `7ebef9a` (2026-10-10) failed because a Playwright browser was missing (ADR 067 prevents that now). Its 184 failures still show in `npm run test:report` as escapes and one-off flaky tests for 30 days. Measured on the run log: those 184 failures all have a recorded duration of 0; no other failure in the log has.

## Decision

1. **A reviewer's result names the commit it read**: `head`, the full id from `git rev-parse HEAD`, taken before reading the diff. `npm run review:record` refuses a result without it, or one whose `head` isn't the HEAD it would be recorded for.
2. **A test that failed in 0 ms never started** (its browser or page didn't come up): it isn't an escape and doesn't make a test flaky. The report says how many such results it left out.

### What makes each rule true

- Rule 1: `resultProblems` (a full 40-character `head`) and `headProblem` in `scripts/review/lib.ts`, called by `scripts/review/record.ts`; tested in `scripts/review/lib.test.ts`. The result format in `docs/reviews/commit-review.md` asks for `head`.
- Rule 2: `neverStarted` in `scripts/test-impact/analysis.ts`, used by `checkEscapes` and `flakyTests` (so both the full run's report and `npm run test:report` follow it); tested in `scripts/test-impact/analysis.test.ts`; `scripts/test-report.ts` prints the count.

## Where this lives

`docs/architecture.md` §1: "The review gate before a push" (`scripts/review/`), "Which tests a change can affect (the test tiers)" (`analysis.ts`).

## Sync impact

None.

## Consequences

- Reviews written before this ADR have no `head`; they are already recorded, and only new results are checked.
- A real test that fails in exactly 0 ms would be missed; none has in the log, and Playwright reports at least a millisecond for a test that ran.

## Revisit if

Playwright starts reporting 0 for tests that ran, or a reviewer can't run git.
