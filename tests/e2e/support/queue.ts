import type { Page } from '@playwright/test';

/**
 * Holds the app's serial queue, as a slow write would, until `releaseQueue` (the dev hook in `dev.ts`,
 * ADR 055): input made meanwhile waits behind it. Resolves once the hold is in effect, after what was
 * already queued. Release within 10 s, or the watchdog does (ADR 053).
 */
export async function holdQueue(page: Page) {
  await page.evaluate(() => (window as unknown as { __holdQueue: () => Promise<void> }).__holdQueue());
}
export async function releaseQueue(page: Page) {
  await page.evaluate(() => (window as unknown as { __releaseQueue: () => void }).__releaseQueue());
}

/** Resolves once the app's serial queue has run everything queued so far (the store's `idle()`, ADR 057). */
export async function queueIdle(page: Page) {
  await page.evaluate(() => (window as unknown as { __cinnabar: { idle(): Promise<void> } }).__cinnabar.idle());
}
