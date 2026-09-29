import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against the web build's dev server, in Chromium and in WebKit (the engine
// of Tauri's macOS webview and of iOS Safari).
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // At the default (half the cores, 7 here) Chromium and WebKit together can starve WebKit of
  // animation frames when the machine is busy, and clicks then time out waiting for "stable".
  // Four is ~12 s slower and hasn't stalled. No local retries: they would hide real races.
  // E2E_WORKERS overrides it on a smaller machine (2 on the VPS, which also runs Hermes).
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : process.env.CI ? undefined : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:1420', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: 'npm run dev -w @cinnabar/app',
    url: 'http://localhost:1420',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
