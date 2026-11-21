// [UI-96] ADR 187 points 1–3: a new task within reach, by the input: New task in the view's header with a mouse, the
// floating + under a finger at any size; neither in the Logbook. Which views offer it is core's (`offersNewTask`).
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { entryOpen, quickAddSheet } from './support/entry';
import { screenTitle, sidebar, viewsBack } from './support/landmarks';
import { row, taskPane } from './support/rows';

const header = (page: Page) => page.locator('.view-header');
const plus = (page: Page) => page.locator('.float-add');

test('[UI-96] with a mouse, New task in the view’s header opens the entry row where the task will appear; no floating +; none in the Logbook', async ({
  app: page,
}) => {
  await expect(plus(page)).toHaveCount(0);
  await header(page).getByRole('button', { name: 'New task' }).click();
  const input = await entryOpen(page);
  await expect(input).toBeInViewport();
  await page.keyboard.type('Made from the header');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Made from the header')).toBeVisible();
  await sidebar(page)
    .getByRole('button', { name: /^Logbook/ })
    .click();
  await expect(screenTitle(page)).toHaveText('Logbook');
  await expect(header(page).getByRole('button', { name: 'New task' })).toHaveCount(0);
});

test.describe('an iPad', () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });

  test('[UI-96] under a finger, the floating + at the bottom right of the list’s column, beside a task’s pane, never over it; it opens the entry row; none in the Logbook', async ({
    app: page,
  }) => {
    await expect(page.locator('html')).toHaveAttribute('data-pointer', 'coarse');
    await expect(header(page).getByRole('button', { name: 'New task' })).toHaveCount(0);
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toBeVisible();
    const [box, list] = await Promise.all([plus(page).boundingBox(), page.locator('main').boundingBox()]);
    expect(box!.x + box!.width).toBeLessThanOrEqual(list!.x + list!.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(list!.y + list!.height);
    await page.keyboard.press('Escape');
    await plus(page).tap();
    await entryOpen(page); // the desktop's arrangement: the entry row in the list, as N opens it
    await expect(quickAddSheet(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await sidebar(page)
      .getByRole('button', { name: /^Logbook/ })
      .tap();
    await expect(screenTitle(page)).toHaveText('Logbook');
    await expect(plus(page)).toHaveCount(0);
  });
});

test('@phone [UI-96] [UI-24] the floating + is on a view’s list, and not in the Logbook', async ({ app: page }) => {
  await expect(plus(page)).toBeVisible();
  await viewsBack(page).tap();
  await sidebar(page)
    .getByRole('button', { name: /^Logbook/ })
    .tap();
  await expect(screenTitle(page)).toHaveText('Logbook');
  await expect(plus(page)).toHaveCount(0);
});
