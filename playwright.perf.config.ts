import { defineConfig } from '@playwright/test';
import base from './playwright.config';
import { PERF_DIR } from './scripts/lib/paths';

// [UI-36] on the real stack (B-48): the built app in Chromium and WebKit, one test at a time and alone (`npm run
// test:perf`, ADR 051), no retry (a time over budget is a finding, not a flake).
export default defineConfig({
  ...base,
  testDir: PERF_DIR,
  testMatch: '*.spec.ts',
  workers: 1,
  retries: 0,
  failOnFlakyTests: false,
  globalSetup: './tests/setup/run-folder.ts',
  projects: (base.projects ?? []).filter((p) => p.name === 'chromium' || p.name === 'webkit'),
});
