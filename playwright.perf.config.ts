import { defineConfig } from '@playwright/test';
import base from './playwright.config';
import { PERF_DIR } from './scripts/lib/paths';

// [UI-36] on the real stack (B-48): the built app in Chromium and WebKit, one test at a time and alone (`npm run
// perf:browser`, a step of the full run, ADR 051, ADR 178), no retry (a time over budget is a finding, not a flake). Nothing
// that slows the page it times: no trace, no coverage recording (the script clears the full run's), its own report.
export default defineConfig({
  ...base,
  testDir: PERF_DIR,
  testMatch: '*.spec.ts',
  testIgnore: 'sweep.spec.ts', // `npm run perf:sweep`'s (playwright.sweep.config.ts)
  workers: 1,
  retries: 0,
  failOnFlakyTests: false,
  globalSetup: './tests/setup/run-folder.ts',
  reporter: [['list']],
  use: { ...base.use, trace: 'off' },
  projects: (base.projects ?? [])
    .filter((p) => p.name === 'chromium' || p.name === 'webkit')
    .map((p) => ({ ...p, use: { ...p.use, trace: 'off' } })),
});
