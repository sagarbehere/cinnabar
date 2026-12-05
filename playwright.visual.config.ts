import { defineConfig, devices } from '@playwright/test';
import { VISUAL_DIR } from './scripts/lib/paths';
import { DEFAULT_PORTS } from './tests/e2e/support/server';
import { PHONE_PROJECT } from './tests/visual/phone';
import { hangBoundMs } from './scripts/lib/load-limits';

// Visual regression: screenshots of every Histoire story variant (each shows light and dark)
// ([UI-28]). Baselines are per platform; updating them needs a `visual-change:` commit line.
// VISUAL_PORT: the background full run (`verify:commit`, ADR 042) uses its own port.
const port = Number(process.env.VISUAL_PORT ?? DEFAULT_PORTS.visual);

export default defineConfig({
  testDir: VISUAL_DIR,
  globalSetup: './tests/setup/run-folder.ts', // ADR 163: the run's own temporary folder, empty at its end
  // ADR 079: the stories share nothing, so they run in parallel (75 s on one worker, 15 s on seven, measured).
  fullyParallel: true,
  // Its own output folder, beside the end-to-end tests' and not in it: Playwright clears its folder on start, and the
  // full run runs the two side by side and reads the end-to-end step's WebKit traces from `test-results/` (ADR 078).
  outputDir: 'test-results-visual',
  snapshotPathTemplate: '{testDir}/__snapshots__/{arg}-{platform}{ext}',
  // Playwright's own defaults (30 s, 5 s), stretched as the end-to-end tests' are (ADR 217): a screenshot that waits for two
  // alike only times out on a hang, and a loaded full run once took a story past the bare 5 s
  timeout: hangBoundMs(30_000),
  expect: { timeout: hangBoundMs(5_000), toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled' } },
  // ADR 048 (Q35): one retry that classifies a failure, never one that turns a run green.
  retries: 1,
  failOnFlakyTests: true,
  // VISUAL_JSON: also write a JSON report there, so the run log can tell a flaky snapshot (ADR 048).
  ...(process.env.VISUAL_JSON ? { reporter: [['list'], ['json', { outputFile: process.env.VISUAL_JSON }]] } : {}),
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 },
    },
    // ADR 174 decision 3, R-323: every story the phone shows, at an iPhone's width, in the phone's arrangement under a finger
    // (`tests/visual/stories.spec.ts` marks the page and leaves out the desktop's own stories). Chromium, as the desktop's,
    // so the two differ by the arrangement alone.
    {
      name: PHONE_PROJECT,
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
    },
  ],
  // Serves the build `npm run visual` (scripts/visual.ts) made just before: the stories are listed from
  // it when the tests are collected, so it must exist first, and it is built once (R-42).
  webServer: {
    command: `npx vite preview --outDir .histoire/dist --port ${port} --strictPort`,
    url: `http://localhost:${port}/histoire.json`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
