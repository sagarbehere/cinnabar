// [UI-90] The page hidden or shown, as the browser reports it (ADR 175): its visibility, then the event the app listens to.
import type { Page } from '@playwright/test';

export async function pageVisibility(page: Page, state: DocumentVisibilityState): Promise<void> {
  await page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}
