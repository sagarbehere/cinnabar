import { configDefaults, defineConfig } from 'vitest/config';
import { PERF_TEST_GLOBS, UNIT_TEST_GLOBS } from './scripts/lib/paths';

// ADR 049, decision 3: these files run a second time with the core on Evolu (TEST_ADAPTER=evolu), as
// `npm run test:evolu` in the full run only: on the Mac it takes ~13 s, over the 10 s `npm test` may grow.
export const ON_BOTH_ADAPTERS = ['packages/core/src/tasks.test.ts', 'packages/core/src/commands/commands.test.ts', 'packages/core/src/tasks-view.test.ts'];

export default defineConfig({
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: UNIT_TEST_GLOBS, exclude: [...configDefaults.exclude, ...PERF_TEST_GLOBS] } },
      // ADR 051: a time budget measured beside other tests measures the load, so it runs alone (`npm run test:perf`).
      { extends: true, test: { name: 'perf', include: PERF_TEST_GLOBS } },
      // Opening an Evolu replica costs ~0.1 s, and [CMD-31] opens one per palette command (~100):
      // over 5 s, though nothing hangs.
      { extends: true, test: { name: 'evolu', include: ON_BOTH_ADAPTERS, env: { TEST_ADAPTER: 'evolu' }, testTimeout: 30_000 } },
    ],
    // On a slow machine (E2E_SLOW_MACHINE, set on the VPS; see playwright.config.ts) all test files
    // running in parallel on 4 shared CPUs pushed a test that takes under 1 s alone past the 5 s
    // default (the large-dataset check in tests/integration/fixture.test.ts).
    ...(process.env.E2E_SLOW_MACHINE ? { testTimeout: 30_000 } : {}),
  },
});
