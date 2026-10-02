import type { Page } from '@playwright/test';

/**
 * Holds the app's serial queue, as a slow write would, until `releaseQueue` (the dev hook in `dev.ts`,
 * ADR 055): input made meanwhile waits behind it. Release within 10 s, or the watchdog does (ADR 053).
 */
export async function holdQueue(page: Page) {
  await page.evaluate(() => (window as unknown as { __holdQueue: () => void }).__holdQueue());
}
export async function releaseQueue(page: Page) {
  await page.evaluate(() => (window as unknown as { __releaseQueue: () => void }).__releaseQueue());
}
