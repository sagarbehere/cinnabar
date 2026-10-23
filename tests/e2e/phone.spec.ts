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

// [UI-87] [UI-84] ADR 172 decision 3: Back through the browser's own history, as iOS's edge swipe goes back; a task's
// screen's "‹" goes the same way. Each case of the count is the store's (`phone-history.test.ts`): this proves the wiring.
test('@phone [UI-87] [UI-84] the browser’s back closes a task’s screen, then the list for the views screen; “‹” goes back the same way', async ({ app: page }) => {
  const details = page.getByRole('complementary', { name: 'Task details' });
  await row(page, 'Send invoice').tap();
  await page.keyboard.press('Space');
  await details.getByRole('button', { name: 'Back' }).tap();
  await expect(details).toBeHidden();
  await expect(screenTitle(page)).toBeVisible();
  await page.keyboard.press('Space'); // the row is still selected
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Task actions' }).tap(); // [UI-84] its "⋯"
  const menu = page.getByRole('menu', { name: 'Task actions' });
  await expect(menu.getByRole('menuitem')).toHaveText([/New subtask/, /Move to/, /Delete task/]);
  await page.goBack(); // the menu first
  await expect(menu).toBeHidden();
  await expect(details).toBeVisible();
  await page.goBack();
  await expect(details).toBeHidden();
  await expect(screenTitle(page)).toBeVisible();
  await page.goBack();
  await expect(sidebar(page)).toBeVisible();
  await expect(screenTitle(page)).toBeHidden();
});
