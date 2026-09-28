import { defineConfig, devices } from '@playwright/test';

// Visual regression: screenshots of every Histoire story variant (each shows light and dark)
// ([UI-28]). Baselines are per platform; updating them needs a `visual-change:` commit line.
export default defineConfig({
  testDir: 'tests/visual',
  snapshotPathTemplate: '{testDir}/__snapshots__/{arg}-{platform}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled' } },
  use: { baseURL: 'http://localhost:4567' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 } }],
  webServer: {
    command: 'npm run story:build -w @cinnabar/ui && npx vite preview --outDir .histoire/dist --port 4567 --strictPort',
    url: 'http://localhost:4567/histoire.json',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
