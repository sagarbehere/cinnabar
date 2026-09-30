import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'scripts/**/*.test.ts', 'tests/**/*.test.ts'],
    // On a slow machine (E2E_SLOW_MACHINE, set on the VPS; see playwright.config.ts) all test files
    // running in parallel on 4 shared CPUs pushed a test that takes under 1 s alone past the 5 s
    // default (the large-dataset check in tests/integration/fixture.test.ts).
    ...(process.env.E2E_SLOW_MACHINE ? { testTimeout: 30_000 } : {}),
  },
});
