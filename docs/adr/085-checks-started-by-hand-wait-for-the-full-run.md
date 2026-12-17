# 085. Checks started by hand wait for the full run; a test name's straight apostrophe is named before the type checker

- Status: accepted (by owner, 2026-10-12, in conversation: the full run's lock also holds back `npm test`, `npm run typecheck` and `npm run arch:check` started by hand, which wait, saying so; a check for a straight `'` inside a single-quoted test name, flagged before the type checker's less readable error, as a signature that `typecheck` also runs first); amended by the owner's answer to Q61 (2026-10-16, in conversation, `docs/reviews/2026-10-16-decisions.md`): every npm script that starts a test or check tool waits; superseded by ADR 134 (the process is in `docs/process.md`); amended by ADR 257 (a run's steps exempt by its run id)
- Date: 2026-10-12
- Amends: ADR 065 (what waits for the full run's lock)

## Context

- **The load.** The full run of `531c828` failed (29 WebKit tests, 17.2 min against ~5.4) while I ran the unit suites, two type checks and an `arch:check` by hand in the main checkout, and the machine was swapping (guidance log, 2026-10-12). ADR 065's lock holds back only `verify:fast` and another full run; the commands run by hand looked light and aren't (`arch:check` took over 120 s).
- **The apostrophes.** Three times in one session (2026-10-12, ADR 080 unit b) a test name had a straight apostrophe inside single quotes (`it('doesn't …')`). That isn't valid code, so the type checker reports a syntax error some lines away (`',' expected`), which takes reading to trace. ESLint can't help: it can't parse the file either. Only a check on the text can name it.

## Decision

1. **`npm test`, `npm run typecheck` and `npm run arch:check` wait while a full run holds the lock** (ADR 065), saying once what they wait for, then run. The full run's own steps don't wait for it, nor does anything it starts. Whatever runs them (by hand, `verify:fast`'s steps, the pre-commit hook) waits the same way. **Amended (Q61, 2026-10-16, R-97):** every npm script that starts Vitest, Playwright, a linter or the dependency checker waits the same way (`lint`, `lint:deps`, `lint:css`, `test:evolu`, `test:perf`, `e2e`, `visual`, `bench` start with `tsx scripts/wait-for-full-run.ts <name> &&`); exempt by name, each with its reason in `scripts/test-impact/tier-lock.test.ts`: `spec:check` and `docs:check` (the owner's choice), and the light ones that start no test or lint tool.
2. **A straight apostrophe inside a single-quoted test name is named in plain words**, with the file and line: a `describe(`, `it(` or `test(` name (with `.skip`, `.only` and the like) whose single-quoted string ends just before a letter, or a space and a letter, as `'doesn'` + `t` and `'the users'` + ` list` do (a string argument is never followed by a word). Not caught (review F1): a name continued on the next line, and `it.each(…)('…')`; the type checker still refuses those. Escaped quotes (`\'`), the typographic `’` the repo uses, and double-quoted or backtick names pass.
   - **Placement** (the owner's choice of three): the pattern is an ownership signature (`test-name-apostrophe`, at zero, in `arch:check`), and the same signature also runs first in `npm run typecheck`, before `tsc`, through a small entry point that scans test files with it. Why both: `verify:quick` stops at the type checker's failure before `arch:check` runs, so a signature alone would never be seen first; the signature keeps the pattern in the one file that owns patterns, with its let-through tests.

### What makes each rule true

- Rule 1: `waitForFullRun` (`scripts/test-impact/tier-lock.ts`). `arch:check` calls it first (`scripts/arch/check.ts`); `test` and `typecheck` in `package.json` start with `tsx scripts/wait-for-full-run.ts <name> &&`. `acquireFullRunLock` puts the holder's pid in `CINNABAR_FULL_RUN_PID`, which every step the full run starts inherits (`verify-commit.ts` passes `process.env` on), and `waitForFullRun` doesn't wait for the run that pid names. A stale variable can't exempt anything: it must equal the pid of the run holding the lock now. Tests in `scripts/test-impact/tier-lock.test.ts`: a step of the holding run doesn't wait; another process does, and says so; a variable naming another pid exempts nothing; and the three npm scripts start with the wait (read from `package.json`), so the wiring can't be dropped unseen.
- Rule 2: the signature `test-name-apostrophe` in `scripts/arch/signatures.ts`, with the cases it catches and lets through in `scripts/arch/arch.test.ts`; the entry point `scripts/arch/test-names.ts` runs only that signature over test files with `scanFile`, and `typecheck` runs it first.

## Where this lives

The "Which tests a change can affect (the test tiers)" row of `docs/architecture.md` §1 (`waitForFullRun` now also guards the hand-run checks) and the "Architecture checks" row (the new signature). Scripts only (§2: entry points wire; the rules are in `tier-lock.ts` and `signatures.ts`, with tests).

## Sync impact

None.

## Consequences

- While a full run goes, `npm test`, `npm run typecheck`, `npm run arch:check` and the pre-commit hook wait for it (up to ~7 minutes on the Mac). Reading and editing don't.
- Commands run directly (`npx vitest`, `npx tsc`, `npx playwright test`) don't wait; the habit of running nothing heavy beside a full run still covers them.
- Measured on the Mac (2026-10-12): the wait adds about 0.25 s to `npm test` and `typecheck`, and the test-name scan about 0.3 s more to `typecheck`.

## Revisit if

Waiting blocks work more than a failed full run costs, or another command run by hand is found loading a full run.
