import { expect, test } from './support/fixtures';
import { row } from './support/rows';

// ADR 174: the phone project's smoke test, at an iPhone's size with touch. It grows with the phone's screens ([UI-24]–[UI-27], [UI-83]–[UI-91]).
test('@phone the app opens at a phone’s size, and a tap reaches a row', async ({ app: page }) => {
  expect(page.viewportSize()?.width).toBeLessThan(600);
  await row(page, 'Send invoice').tap();
  await expect(page.locator('.row.selected', { hasText: 'Send invoice' })).toBeVisible();
});
