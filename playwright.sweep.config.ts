import { defineConfig, devices } from '@playwright/test';
import perf from './playwright.perf.config';
import { hostUserAgent } from './tests/e2e/support/platform';

// ADR 186 decision 4 (`npm run perf:sweep`): every palette command at 10,000 tasks on the built app, in Chromium alone
// (slowed through DevTools, which only Chromium offers), in the desktop's arrangement and the phone's. Alone and
// unretried, as `perf:browser` (ADR 051).
const chrome = {
  ...devices['Desktop Chrome'],
  userAgent: hostUserAgent(devices['Desktop Chrome'].userAgent),
  trace: 'off' as const,
};
export default defineConfig({
  ...perf,
  testMatch: 'sweep.spec.ts',
  testIgnore: [],
  projects: [
    { name: 'sweep-desktop', use: { ...chrome, viewport: { width: 1440, height: 900 } } },
    // The phone's arrangement (ADR 172): an iPhone 15's window, touch first.
    { name: 'sweep-phone', use: { ...chrome, viewport: { width: 393, height: 659 }, hasTouch: true, isMobile: true } },
  ],
});
