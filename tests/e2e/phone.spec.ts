import { expect, test } from './support/fixtures';
import { row } from './support/rows';
import { screenTitle, sidebar } from './support/landmarks';

// ADR 174: the phone project's smoke test, at an iPhone's size with touch. It grows with the phone's screens ([UI-24]–[UI-27], [UI-83]–[UI-91]).
test('@phone the app opens at a phone’s size, and a tap reaches a row', async ({ app: page }) => {
  expect(page.viewportSize()?.width).toBeLessThan(600);
  await row(page, 'Send invoice').tap();
  await expect(page.locator('.row.selected', { hasText: 'Send invoice' })).toBeVisible();
});

// [UI-83] [UI-24] ADR 172: the stack's base. The app opens on the last view's list; "‹ Views" shows the views screen, full
// screen, the list under it; a tap on a view goes forward to its list. The desktop is the other projects'.
test('@phone [UI-83] [UI-24] the views screen and a view’s list, one at a time: ‹ Views goes back, a view goes forward', async ({ app: page }) => {
  const views = sidebar(page);
  await expect(screenTitle(page)).toBeVisible();
  await expect(views).toBeHidden(); // the list on top
  await page.getByRole('button', { name: /Views/ }).first().tap();
  await expect(views).toBeVisible();
  await expect(screenTitle(page)).toBeHidden();
  const box = await views.boundingBox();
  expect(box?.width).toBe(page.viewportSize()?.width); // full screen
  await views.getByRole('button', { name: /^Anytime/ }).tap();
  await expect(screenTitle(page)).toHaveText('Anytime');
  await expect(views).toBeHidden();
});
