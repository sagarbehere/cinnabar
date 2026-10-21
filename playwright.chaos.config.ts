import { defineConfig } from '@playwright/test';
import base from './playwright.config';
import { CHAOS_DIR } from './scripts/lib/paths';

// The chaos test in the browsers (ADR 156), by hand (`npm run test:chaos`): the end-to-end setup and its built
// app, one test in WebKit that opens the Chromium page itself, no retry (a failure is a bug), its trace kept.
export default defineConfig({
  ...base,
  testDir: CHAOS_DIR,
  testMatch: '*.spec.ts',
  workers: 1,
  retries: 0,
  failOnFlakyTests: false,
  globalSetup: './tests/setup/run-folder.ts', // the run's temporary folder (ADR 163), without the coverage map's recording
  use: { ...base.use, trace: 'retain-on-failure' },
  projects: (base.projects ?? []).filter((p) => p.name === 'webkit'),
});
