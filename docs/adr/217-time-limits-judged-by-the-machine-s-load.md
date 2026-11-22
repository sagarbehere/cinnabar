# 217. Test time limits: a wait catches a hang, a budget is judged only on a quiet machine

- Status: **proposed** (the owner asked for it, 2026-11-22, in conversation; to be accepted before it is built)
- Date: 2026-11-22
- Changes: the habit in `docs/progress.md` "a timing-only failure is rerun alone first", and B-156's "a reasoned longer timeout on them (not a global one)"

## Context

The Mac that runs the full runs and the sweeps is shared: finzytrack's tests, Spotlight and photo analysis often hold its load at 15–40 on 14 cores. Since 2026-10-15, 11 commits record a test over a time limit under such load that passed rerun alone (`git log` for "passed alone", "rerun alone", "under load"); B-156 counts 4 of 5 full runs failing on unit-test timeouts the same way. None stayed over its limit once the machine was quiet. Each rerun costs 10–25 minutes and a judgement, and the answer has always been the load. The owner (2026-11-22): the time limits stay; the reruns by hand should stop.

Two kinds of limit are mixed up:

- **A wait in a correctness test** (vitest's 5 s default, the replica tests' 30 s, Playwright's timeouts and expects): it exists to catch a hang, not to measure speed. A busy machine trips it without anything being wrong.
- **A performance budget** (`test:perf`, `perf:browser`, `perf:sweep`): it measures speed, at about twice what was measured on a quiet machine. Under load it measures the load.

## Decision

1. **A wait catches a hang, so it is long enough that only a hang trips it.** In the full run (`verify:commit`), the correctness tiers (`test`, `test:evolu`, the end-to-end tests) take timeouts several times their quiet-machine need, one setting per tier, not one per test: vitest's test timeout and Playwright's test and expect timeouts. `verify:fast` keeps today's short ones, which run with the machine at hand. Tests keep waiting on a condition, never a fixed delay (`e2e-wait-literal`, `timer-literal`). B-156's per-test timeouts (`MANY_WRITES_MS`, `PROPERTY_ON_STORAGE_MS`) fold into the tier's.
2. **A budget counts only when measured on a quiet machine.** The perf tiers sample the load average beside each measurement. A measurement over its budget while the 1-minute load is above half the cores is not a failure: it is marked "not measured, load N", and the runner retries it within the same run once the load falls below that, waiting up to a set time (the runner's own, in `timing.ts`'s test constants).
3. **What each result means.** Within budget: passed, at any load. Over budget at a quiet load (first try or retry): failed, as today. Over under load and never quiet within the wait: **unmeasured**, which the run's summary and `test:report` list by name; it is neither passed nor failed, and a deploy or a session's end needs it measured (the tier rerun once the machine is quiet). The threshold and the wait are named constants, the threshold derived from the core count, not written as 7.
4. **The budgets themselves are unchanged**, and no budget is scaled by the load or a benchmark: a slowdown in the code fails on a quiet machine as it does now.
5. **The habit retires.** "A timing-only failure is rerun alone first" leaves `docs/progress.md`; `docs/process.md` item 8 says what the full run does with a budget missed under load: the runner does the rerun, and a failure it reports is one to fix.

## Where this lives

`scripts/verify-commit.ts` (the tiers' timeouts in the full run), `vitest.config.ts`, `playwright.config.ts`, the perf configs and their budget helper (the load check and the retry), `scripts/test-report.ts` (unmeasured listed), `docs/process.md` item 8, `docs/progress.md` (the retired habit), `docs/backlog.md` (B-156 closed by it). No spec ID changes: tests only.

## Sync impact

None.

## Consequences

- A full run under load passes or fails on what is wrong, not on the machine; no reruns by hand.
- A full run under load may take longer: the perf tier waits for a quiet moment, bounded by the wait.
- A hang takes longer to be reported in the full run (the long timeout), a few minutes at most.
- A budget missed at a quiet load is a real regression, so it is never rerun to see if it passes.

## Revisit if

A run leaves budgets unmeasured more than now and then (the machine is never quiet: run the perf tier on the VPS, or at night); or a real slowdown is found that the quiet-machine rule hid.
