// [UI-67] Clicking a view in the sidebar shows its list, whatever screen is open; an editor with
// unsaved changes asks first.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { row } from './support/rows';
import { screenTitle, sidebar, viewEditor } from './support/landmarks';

const question = (page: Page) => page.getByRole('alertdialog', { name: 'Unsaved changes' });

async function openEditor(page: Page) {
  await page.keyboard.press('/'); // Today's editor, on the Text tab
  await expect(viewEditor(page).getByRole('textbox', { name: 'Filter text' })).toBeFocused();
}

test.describe('leaving a screen from the sidebar', () => {
  test('[UI-67] a sidebar view closes Settings, Help or the Trash and shows its list', async ({ app: page }) => {
    for (const open of [
      // arch-exception(e2e-screen-open): the screen opened with no wait after it, as this test checks what the next click does to it
      () => page.keyboard.press(`${mod}+,`),
      // arch-exception(e2e-screen-open): as above
      () => sidebar(page).getByRole('button', { name: 'Help' }).click(),
      () =>
        sidebar(page)
          .getByRole('button', { name: /^Trash/ })
          .click(),
    ]) {
      await open();
      await expect(screenTitle(page)).not.toHaveText('Today');
      await sidebar(page)
        .getByRole('button', { name: /^Inbox/ })
        .click();
      await expect(screenTitle(page)).toHaveText('Inbox');
      await expect(page.getByRole('tree')).toBeVisible();
      await sidebar(page)
        .getByRole('button', { name: /^Today/ })
        .click();
      await expect(screenTitle(page)).toHaveText('Today');
    }
  });

  test('[UI-67] an editor without changes closes at once', async ({ app: page }) => {
    await openEditor(page);
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click();
    await expect(viewEditor(page)).toHaveCount(0);
    await expect(screenTitle(page)).toHaveText('Upcoming');
  });

  test('[UI-67] an editor with changes asks over it: Keep editing (or Esc, or Enter) stays, Discard opens the view; it holds the keys while it asks', async ({
    app: page,
  }) => {
    await openEditor(page);
    const text = viewEditor(page).getByRole('textbox', { name: 'Filter text' });
    await text.fill('open & #calls');
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click();
    await expect(question(page)).toContainText('Discard your changes to “Today”?');
    await expect(question(page).getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question(page)).toHaveCount(0);
    await expect(text).toHaveValue('open & #calls');

    // ADR 105: the question holds every key while it asks: ⌘⏎ doesn't save behind it; Enter presses the focused answer.
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click();
    await expect(question(page)).toBeVisible();
    await page.keyboard.press(`${mod}+Enter`);
    await queueIdle(page); // a save would be queued: wait before asserting it didn't happen
    await expect(question(page)).toBeVisible();
    await page.keyboard.press('Enter'); // Keep editing
    await expect(question(page)).toHaveCount(0);
    await expect(viewEditor(page)).toBeVisible();
    await expect(text).toHaveValue('open & #calls');

    // Also for a filter that doesn't parse yet.
    await text.fill('open & (');
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(viewEditor(page)).toBeVisible();
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click();
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(viewEditor(page)).toHaveCount(0);
    await expect(screenTitle(page)).toHaveText('Upcoming');

    // Today was not changed.
    await sidebar(page)
      .getByRole('button', { name: /^Today/ })
      .click();
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
    await expect(row(page, 'Pay property tax')).toBeVisible();
  });
});
