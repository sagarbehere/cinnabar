# 217. Test time limits: a wait catches a hang, a budget is judged only on a quiet machine

- Status: **accepted (by owner, 2026-11-22, in conversation: "Yes. But make sure these limits are tunable if they prove too suffocating", to the three values as put to him: busy above half the cores, a wait of about 10 minutes, correctness timeouts about 5× their need)**; amended by ADR 252 (the load doesn't measure memory: the full run also watches free memory)
- Date: 2026-11-22
- Changes: the habit in `docs/progress.md` "a timing-only failure is rerun alone first", and B-156's "a reasoned longer timeout on them (not a global one)"

## Context

The Mac that runs the full runs and the sweeps is shared: finzytrack's tests, Spotlight and photo analysis often hold its load at 15–40 on 14 cores. Since 2026-10-15, 11 commits record a test over a time limit under such load that passed rerun alone (`git log` for "passed alone", "rerun alone", "under load"); B-156 counts 4 of 5 full runs failing on unit-test timeouts the same way. None stayed over its limit once the machine was quiet. Each rerun costs 10–25 minutes and a judgement, and the answer has always been the load. The owner (2026-11-22): the time limits stay; the reruns by hand should stop.

Two kinds of limit are mixed up:

- **A wait in a correctness test** (vitest's 5 s default, the replica tests' 30 s, Playwright's timeouts and expects): it exists to catch a hang, not to measure speed. A busy machine trips it without anything being wrong.
- **A performance budget** (`test:perf`, `perf:browser`, `perf:sweep`): it measures speed, at about twice what was measured on a quiet machine. Under load it measures the load.

## Decision

1. **A wait catches a hang, so it is long enough that only a hang trips it.** In the full run (`verify:commit`), the correctness tiers (`test`, `test:evolu`, the end-to-end tests) take timeouts about 5 times their quiet-machine need (vitest's 5 s becomes 25 s, Playwright's 30 s and 5 s 150 s and 25 s, the replica tests' 30 s 150 s), one setting per tier, not one per test: vitest's test timeout and Playwright's test and expect timeouts. `verify:fast` keeps today's short ones, which run with the machine at hand. Tests keep waiting on a condition, never a fixed delay (`e2e-wait-literal`, `timer-literal`). B-156's per-test timeouts (`MANY_WRITES_MS`, `PROPERTY_ON_STORAGE_MS`, 30 s and 90 s) stay as they are, already past the stretched default; B-156 closes.
2. **A budget counts only when measured on a quiet machine.** The runner samples the load average every 15 s while a perf tier (`test:perf`, `perf:browser`, `perf:sweep`) runs. A measurement over its budget while the 1-minute load is above half the cores is not a failure: the runner runs the tier again within the same run once the load falls to that line (Playwright only the tests that failed, `--last-failed`), waiting up to 10 minutes.
3. **What each result means.** Within budget: passed, at any load. Over budget at a quiet load (first try or retry): failed, as today. Over under load and never quiet within the wait: **unmeasured**, which the run's summary and `test:report` list by name; it is neither passed nor failed, and a deploy or a session's end needs it measured (the tier rerun once the machine is quiet).
4. **The budgets themselves are unchanged**, and no budget is scaled by the load or a benchmark: a slowdown in the code fails on a quiet machine as it does now.
5. **Tunable, in one place.** The busy threshold (a fraction of the cores, 0.5), the wait (10 minutes) and the full run's timeout factor (5) are named constants in one module beside the test helpers, each overridable for a run by an environment variable that module reads and names, so a setting that proves too tight is changed in one line, or for one run, without touching a test.
6. **The habit retires.** "A timing-only failure is rerun alone first" leaves `docs/progress.md`; `docs/process.md` item 8 says what the full run does with a budget missed under load: the runner does the rerun, and a failure it reports is one to fix.

## Where this lives

the settings' one module (its constants and their environment variables), `scripts/verify-commit.ts` (the tiers' timeouts in the full run), `vitest.config.ts`, `playwright.config.ts`, the perf configs and their budget helper (the load check and the retry), `scripts/test-report.ts` (unmeasured listed), `docs/process.md` item 8, `docs/progress.md` (the retired habit), `docs/backlog.md` (B-156 closed by it). No spec ID changes: tests only.

## Sync impact

None.

## Consequences

- A full run under load passes or fails on what is wrong, not on the machine; no reruns by hand.
- A full run under load may take longer: the perf tier waits for a quiet moment, bounded by the wait.
- A hang takes longer to be reported in the full run: up to 2.5 minutes for an end-to-end test.
- A budget missed at a quiet load is a real regression, so it is never rerun to see if it passes.

## Revisit if

A run leaves budgets unmeasured more than now and then (the machine is never quiet: run the perf tier on the VPS, or at night); or a real slowdown is found that the quiet-machine rule hid.

## As built

- **Unit 1** (2026-11-22): `scripts/lib/load-limits.ts` holds the three settings and their variables (`TIMEOUT_FACTOR`, `LOAD_BUSY_FRACTION`, `LOAD_QUIET_WAIT_MIN`; anything but a positive number refused); `fullRunEnv` passes `TIMEOUT_FACTOR` to every step, which `vitest.config.ts` (the default 5 s test and 10 s hook timeouts), `REPLICA_TEST_MS` (through `replicaTimeoutMs`) and `playwright.config.ts` (test and expect) multiply by; a timeout a test passes itself stays as written. `scripts/test-impact/load-judge.ts` judges a run by the load (`judgedByLoad`, tested on a fake clock); the full run runs `BUDGET_STEPS` through `runJudgedStep` (`perf:browser`'s retry with `--last-failed`, `retryOf`), the retry's output after the first try's in the step's log, an unmeasured step named `<step> (unmeasured, load N)` among the failures; `npm run perf:sweep` runs through `scripts/judged-by-load.ts` (exit 2 when unmeasured). `test:report` lists the unmeasured budgets of its period.


## Amendment (2026-12-25): a test's own limit stretches too

Accepted (by owner, 2026-12-25, in conversation: "Yes", to stretching the two fixed limits in the full run as every other wait, as put to him).

Decision 1 kept B-156's per-test limits as written, being past the stretched default. They no longer are: the Evolu tests' default is now a replica test's (`replicaTimeoutMs`, 150 s in the full run), past `PROPERTY_ON_STORAGE_MS`'s 90 s, and [CMD-44]'s property test on Evolu has grown from 17–18 s alone (2026-10-31) to 30 s (2026-12-25): aab42c6's full run, under a load of up to 150 after a restart (Spotlight re-indexing, finzytrack beside), timed it out at 90 s; alone it passed twice.

1. **Core's two named limits** (`PROPERTY_ON_STORAGE_MS`, `MANY_WRITES_MS`, core's `testing.ts`) are stretched where they are defined, by `scaledTimeout`: the full run's factor, as the Evolu project's own limit and the agent's tests' are; as written elsewhere.
2. **The guard holds the form it missed:** `test-timeout-literal` let an imported name through as its module's to answer for, but never read the module: it now also reads the test helpers (`TEST_SUPPORT`), where an exported `…_MS` bound written as a number is caught; and a bound given to a test on a line of its own (the formatter's split of `}, 30_000);`): a number, a name this file defines unstretched, or a sum (`3 * LOCK_WAIT_MS + 5_000`), a test's own limit never being a promptness bound; and `REPLICA_TEST_MS` in test code, where `replicaTimeoutMs()` is the stretched limit.
