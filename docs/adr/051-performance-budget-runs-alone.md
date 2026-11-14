# 051. The performance budget runs alone in the full run, and opening a view gets 150 ms

- Status: accepted (by owner, 2026-10-02, in conversation: the budget for opening a view is 150 ms, and the budget test runs on its own in the full run; [UI-37] keeping 50 ms and `npm run bench` staying as it is were stated before the owner said "proceed"); amended by ADR 178 (a browser benchmark, its own step `perf:browser`); [UI-36]'s budget raised to 300 ms (the owner, 2026-11-14, f5875ca: budgets at about twice what is measured)
- Date: 2026-10-02
- Amends: ADR 042 (which tier runs the performance budget)

## Context

The performance budget ([UI-36], [UI-37]) is checked by `tests/perf/budget.test.ts`, which ran inside `npm test`: in `verify:quick`, so in both tiers. There it shares the machine with ~50 other test files running in parallel, and in `verify:fast` also with the background full run of ADR 042.

The full run of `d8f7879` failed on that test alone: opening a view took 108 ms against 100 ms. Alone it takes ~82 ms (`npm run bench`). R-39 gave the dataset real 22-character ids, which cost ~16 ms (measured by R-39's review) and used up the headroom that parallel load had been eating. The test had failed the same way twice before inside `npm test` while a full run was going (guidance log, R-40 step 3). A timing measured under whatever else happens to run is a measurement of the load, not of the app.

## Decision

1. **[UI-36]'s budget is 150 ms** (was 100 ms) on an M-series Mac. [UI-37] keeps 50 ms.
2. **The budget test runs on its own, in the full run only.** `tests/perf/**/*.test.ts` leave Vitest's `unit` project for a `perf` project, run by `npm run test:perf`. That is a step of its own in the full run (`fullRunSteps`, and `npm run verify`), right after `verify:quick`, so no other test runs beside it. `npm test`, and so `verify:fast`, no longer runs it.
3. `npm run bench` is unchanged: it measures alone and warns at more than 20% over `tests/perf/baseline.json`.

## Where this lives

- `PERF_TEST_GLOBS` beside `UNIT_TEST_GLOBS` in `scripts/lib/paths.ts` (the "Script helpers" row); `vitest.config.ts` uses both.
- `fullRunSteps` in `scripts/test-impact/analysis.ts` (the "test tiers" row).

## Sync impact

None.

## Consequences

- A slower view shows up after the commit (in the background full run), not before it. `npm run bench` is still there to check by hand when a change touches queries.
- The full run's step still shares the machine with whatever runs outside it (a `verify:fast` in the main checkout, other work). 150 ms leaves ~70 ms over today's ~82 ms for that.

## Revisit if

The budget test fails a full run that nothing else was running beside, or opening a view creeps toward 150 ms alone (`npm run bench`).

## Amended (by owner, 2026-11-02, in conversation: Q120)

`npm run bench` and its baseline (`tests/perf/baseline.json`, from 2026-10-02) are retired: it timed `queryOutline`, which no product code calls any more, and `test:perf`, `perf:browser` (ADR 178) and `perf:sweep` (ADR 186) cover what it was for.
