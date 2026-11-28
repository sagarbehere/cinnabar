import { defineConfig, devices } from '@playwright/test';
import { E2E_DIR } from './scripts/lib/paths';
import { hangBoundMs } from './scripts/lib/load-limits';
import { WEBKIT_TRACE_ENV } from './scripts/test-impact/trace-env';
import { DEFAULT_PORTS, servesBuiltApp } from './tests/e2e/support/server';
import { hostUserAgent } from './tests/e2e/support/platform';
import { PHONE_TITLE } from './tests/e2e/support/phone';

// End-to-end tests run in Chromium and in WebKit (the engine of Tauri's macOS webview and of iOS Safari), and the tests tagged `@phone`
// in WebKit at an iPhone's size with touch (ADR 174), against
// the web build's dev server (verify:fast) or the built app (the full run, a slow machine; `tests/e2e/support/server.ts`).
//
// E2E_SLOW_MACHINE=1 (set on the VPS) is for a machine far slower than an M-series Mac. The dev
// server sends hundreds of unbundled modules on every page load, which there took longer than the
// 5 s the tests wait for the first rows. So instead the tests run against a development-mode build
// (the dev URL hooks still work) served by `vite preview`, built fresh for every run and never
// reused, since a stale build would test old code. Every wait is stretched there (`slowMachineMs`, scripts/lib/load-limits.ts).
// E2E_BUILT=1 (set by the full run) uses the same built app at a fast machine's waits: about 30% faster than the
// dev server, and under the web build's exact policy (`tests/e2e/support/server.ts`).
const built = servesBuiltApp();
// E2E_PORT: the background full run (`verify:commit`, ADR 042) uses its own port, so `verify:fast`
// can run in the working checkout at the same time. E2E_JSON: also write a JSON report there (for
// the run log, ADR 042).
const port = Number(process.env.E2E_PORT ?? DEFAULT_PORTS.e2e);
const url = `http://localhost:${port}`;

export default defineConfig({
  testDir: E2E_DIR,
  fullyParallel: true,
  // Playwright's own defaults (30 s, 5 s); ADR 217: a slow machine and the full run (`TIMEOUT_FACTOR`) stretch them, as
  // a timeout only catches a hang, by the factors a test's own bound takes (`hangMs`).
  timeout: hangBoundMs(30_000),
  expect: { timeout: hangBoundMs(5_000) },
  // At the default (half the cores, 7 here) Chromium and WebKit together can starve WebKit of
  // animation frames when the machine is busy, and clicks then time out waiting for "stable".
  // Four is ~12 s slower and hasn't stalled. The built app (the full run, beside Evolu's tests and the snapshots) takes
  // six: measured on 14 cores, six ran clean, eight clean twice, ten starved WebKit (156 failures). Eight is faster alone
  // (226 s against 273) but no faster in the full run, where it slows the steps beside it (D98).
  // E2E_WORKERS overrides it on a smaller machine (2 on the VPS, which also runs Hermes).
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : process.env.CI ? undefined : built ? 6 : 4,
  // ADR 048 (Q35), everywhere: one retry sorts a failure into "fails" or "flaky", and a test that
  // needed it still fails the run, so a retry never hides a race.
  retries: 1,
  failOnFlakyTests: true,
  reporter: [
    [process.env.CI ? 'github' : 'list'],
    ...(process.env.E2E_JSON
      ? [['json', { outputFile: process.env.E2E_JSON }] as ['json', { outputFile: string }]]
      : []),
  ],
  globalSetup: './tests/setup/run-folder.ts', // the run's own temporary folder (ADR 163)
  // [UI-39] The built app registers a service worker; only the offline test lets it run (its own build), so every
  // other test loads the app from the server, as before.
  use: { baseURL: url, viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure', serviceWorkers: 'block' },
  projects: [
    // R-138: each browser's user agent names the host's system, which the app reads its keys from (support/platform.ts).
    {
      name: 'chromium',
      grepInvert: PHONE_TITLE,
      use: {
        ...devices['Desktop Chrome'],
        userAgent: hostUserAgent(devices['Desktop Chrome'].userAgent),
        viewport: { width: 1440, height: 900 },
      },
    },
    // ADR 078: the full run sets E2E_WEBKIT_TRACE and keeps the traces of WebKit tests that come out SLOWER.
    {
      name: 'webkit',
      grepInvert: PHONE_TITLE,
      use: {
        ...devices['Desktop Safari'],
        userAgent: hostUserAgent(devices['Desktop Safari'].userAgent),
        viewport: { width: 1440, height: 900 },
        ...(process.env[WEBKIT_TRACE_ENV] ? { trace: 'on' as const } : {}),
      },
    },
    // ADR 174: the phone's own behaviour, and a smoke test of each of its screens; nothing else runs here.
    {
      name: 'phone',
      grep: PHONE_TITLE,
      use: { ...devices['iPhone 15'], ...(process.env[WEBKIT_TRACE_ENV] ? { trace: 'on' as const } : {}) },
    },
  ],
  webServer: built
    ? {
        command: `npm run build:e2e -w @cinnabar/app && npm run preview:e2e -w @cinnabar/app -- --port ${port}`,
        url,
        reuseExistingServer: false,
        timeout: 180_000,
      }
    : {
        command: `npm run dev -w @cinnabar/app -- --port ${port}`,
        url,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
