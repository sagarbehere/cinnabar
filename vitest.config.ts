import { globSync, readFileSync } from 'node:fs';
import { configDefaults, defineConfig } from 'vitest/config';
import { CHAOS_TEST_GLOBS, PERF_TEST_GLOBS, SYNC_TEST_GLOBS, UNIT_TEST_GLOBS } from './scripts/lib/paths';
import { hangBoundMs, replicaTimeoutMs, unitTestTimeoutMs } from './scripts/lib/load-limits';

// ADR 049, decision 3 (Q60): every test file that opens a core with `await testCore(` runs a second time with the
// core on Evolu (TEST_ADAPTER=evolu), the performance budget's files aside (ADR 051), as `npm run test:evolu` in the full run only. Derived, so no list to forget.
/** A call of testCore() in code, not inside a quoted string (the guard's own test names it). */
export const CALLS_TEST_CORE = /(?<!['"`])\bawait testCore\(/;
export const ON_BOTH_ADAPTERS = UNIT_TEST_GLOBS.flatMap((g) =>
  globSync(g, { exclude: ['**/node_modules/**', ...PERF_TEST_GLOBS] }),
)
  .filter((f) => CALLS_TEST_CORE.test(readFileSync(f, 'utf8')))
  .sort();

// ADR 073, decision 8 (ADR 035, decision 9): the date-sensitive tests run again under three host time
// zones, so a reader of the host's zone shows up. Derived (R-474, D162): every test of filter, core and ui's logic that
// imports a module of dates, times, the clock, reminders or repeats, makes a clock, an instant or a JS Date, asks Intl or
// toLocale…, or names a time zone. 38 files at 2026-11-14, about 24 CPU-seconds (5 s on the Mac) per zone, in every tier.
/** A test file that reads dates or times: what decides it runs under each zone. */
export const READS_TIME =
  /from '[./@a-z/-]*(?:clock|dates|date-group|shown-date|now|reminder[a-z-]*|repeat[a-z-]*|recurr[a-z-]*|occurrence[a-z-]*)'|\b(?:fixedClock|zonedInstant|localIsoDate|localDayTime)\(|\btimeZone\b|\bnew Date\(|\bIntl\.|\.toLocale|\.get(?:Hours|Date|Day|FullYear|Month|TimezoneOffset)\(/;
const ZONE_TEST_GLOBS = [
  'packages/filter/src/**/*.test.ts',
  'packages/core/src/**/*.test.ts',
  'packages/ui/src/logic/**/*.test.ts',
  'apps/agent/src/**/*.test.ts', // the agent reads tasks only in the home time zone ([AGENT-15]); a host's zone must not leak in
];
export const ON_THREE_ZONES = ZONE_TEST_GLOBS.flatMap((g) =>
  globSync(g, { exclude: ['**/node_modules/**', ...PERF_TEST_GLOBS] }),
)
  .filter((f) => READS_TIME.test(readFileSync(f, 'utf8')))
  .sort();
const ZONES = { kolkata: 'Asia/Kolkata', utc: 'UTC', 'los-angeles': 'America/Los_Angeles' };

export default defineConfig({
  test: {
    setupFiles: ['tests/setup/close-evolu.ts'],
    globalSetup: ['tests/setup/run-folder.ts'], // ADR 163: the run's own temporary folder, empty at its end
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: UNIT_TEST_GLOBS,
          exclude: [...configDefaults.exclude, ...PERF_TEST_GLOBS, ...CHAOS_TEST_GLOBS, ...SYNC_TEST_GLOBS],
        },
      },
      // R-369: replicas through a relay, with a replica's time wherever the file is, whatever it imports.
      { extends: true, test: { name: 'sync', include: SYNC_TEST_GLOBS, testTimeout: replicaTimeoutMs() } },
      // ADR 051: a time budget measured beside other tests measures the load, so it runs alone (`npm run test:perf`).
      { extends: true, test: { name: 'perf', include: PERF_TEST_GLOBS } },
      // Every test opens Evolu replicas (`REPLICA_TEST_MS`). A property test on storage passes its own (`PROPERTY_ON_STORAGE_MS`, R-312).
      {
        extends: true,
        test: {
          name: 'evolu',
          include: ON_BOTH_ADAPTERS,
          env: { TEST_ADAPTER: 'evolu' },
          testTimeout: replicaTimeoutMs(),
        },
      },
      // ADR 156: Evolu replicas through a relay for a while, so with the Evolu tests in the full run; long alone (`npm run test:chaos`).
      { extends: true, test: { name: 'chaos', include: CHAOS_TEST_GLOBS } },
      ...Object.entries(ZONES).map(([name, TZ]) => ({
        extends: true,
        test: { name: `tz-${name}`, include: ON_THREE_ZONES, env: { TZ } },
      })),
    ],
    // On a slow machine (E2E_SLOW_MACHINE, set on the VPS; see playwright.config.ts) all test files
    // running in parallel on 4 shared CPUs pushed a test that takes under 1 s alone past the 5 s
    // default (the large-dataset check in tests/integration/fixture.test.ts).
    // ADR 217: a test's timeout only catches a hang; a slow machine and the full run (`TIMEOUT_FACTOR`) stretch it, so a
    // busy machine doesn't fail a test that is merely slow.
    testTimeout: unitTestTimeoutMs(),
    hookTimeout: hangBoundMs(10_000), // vitest's default, stretched alike
  },
});
