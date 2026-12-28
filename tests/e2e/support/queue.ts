import type { Page } from '@playwright/test';
import { withHooks } from './hooks';

/**
 * Holds the app's serial queue, as a slow write would, until `releaseQueue` (the dev hook in `dev.ts`,
 * ADR 055): input made meanwhile waits behind it. Resolves once the hold is in effect, after what was
 * already queued. Held over a second, the app shows "Working…" ([UI-92], ADR 177).
 */
export async function holdQueue(page: Page) {
  await withHooks(page, (h) => h.__holdQueue());
}
export async function releaseQueue(page: Page) {
  await withHooks(page, (h) => h.__releaseQueue());
}

/**
 * Resolves once the app's serial queue is empty: everything queued so far, and what those jobs posted (the store's
 * `idle()`, `Runner.settled`, ADR 057). It covers the refresh a write of this page's prompts, as the storage tells its
 * change before the write resolves (the storage contract's [SYNC-03] test), and a key's or click's job, which its handler
 * queues before Playwright's press or click resolves. It doesn't cover a change another page or device makes later.
 */
export async function queueIdle(page: Page) {
  await withHooks(page, (h) => h.__cinnabar.testing.idle());
}
