import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pastCompleteLinger } from './support/timing';
import { enterTasks, entryOpen, entryRow, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { activeTitle, row, taskPane, pointerAway } from './support/rows';
import { screenTitle, toast } from './support/landmarks';
import { openViewByKey } from './support/screens';

/**
 * Moves the keyboard cursor down until it's on a task. Keys run at their turn on the app's queue
 * (ADR 055), so each press is waited for before the cursor is read; reading sooner sees it short of
 * the task while the presses already sent carry it past.
 */
async function arrowTo(page: Page, title: string) {
  for (let i = 0; i < 60 && (await activeTitle(page)) !== title; i++) {
    await page.keyboard.press('ArrowDown');
    await queueIdle(page);
  }
  await expect.poll(() => activeTitle(page)).toBe(title);
}

test.describe('keyboard only', () => {
  test('[CMD-06] [CMD-27] create, nest, complete, edit properties, switch views and undo without a mouse', async ({
    keyboardOnly: page,
  }) => {
    // Create: N opens an entry row; the new task lands in Today (the view's add rules set do → today).
    await page.keyboard.press('n');
    await entryOpen(page);
    await page.keyboard.type('Write the release notes');
    await page.keyboard.press('Shift+Enter'); // ⇧Enter: add it and open the next row (ADR 026)
    await expect(row(page, 'Write the release notes')).toBeVisible();

    // The next row opens below it; Tab makes it a subtask of the task above.
    await entryOpen(page);
    await page.keyboard.press('Tab');
    await page.keyboard.type('Collect screenshots');
    await page.keyboard.press('Enter'); // Enter: add it and finish; the selection is where it was
    await expect(row(page, 'Collect screenshots')).toHaveAttribute('aria-level', '2');
    await expect(row(page, 'Write the release notes')).toHaveAttribute('aria-expanded', 'true');
    await expect(entryRow(page)).toHaveCount(0);

    // Select the new subtask with the arrow keys (entry left the selection alone).
    await arrowTo(page, 'Collect screenshots');

    // Edit properties: P sets priority, D sets the do date in natural language.
    await page.keyboard.press('p');
    await pickerOpen(page, 'Priority');
    await page.keyboard.type('P2');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Collect screenshots').locator('.chip', { hasText: 'P2' })).toBeVisible();

    // Complete with X: it leaves the view after a moment ([CMD-33], ADR 192).
    await page.keyboard.press('x');
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Collect screenshots')).toHaveCount(0, { timeout: pastCompleteLinger() });

    // Undo brings it back to open.
    await page.keyboard.press(`${mod}+z`);
    await expect(row(page, 'Collect screenshots').getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');

    // Switch views with ⌘3 (Upcoming) and back with ⌘2 (Today).
    await openViewByKey(page, 3);
    await expect(screenTitle(page)).toHaveText('Upcoming');
    await expect(row(page, 'Service the water purifier')).toBeVisible();
    await openViewByKey(page, 2);
    await expect(screenTitle(page)).toHaveText('Today');

    // Rename inline with Enter; Escape cancels.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('combobox', { name: 'Title' })).toBeFocused(); // with the title selected
    await page.keyboard.type('Renamed by keyboard');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Renamed by keyboard')).toBeVisible();
  });

  test('[CMD-08] Tab with several tasks selected puts them all under the task above, in the order they are drawn', async ({
    app: page,
  }) => {
    await openViewByKey(page, 7); // All tasks: sorted by hand
    await expect(screenTitle(page)).toHaveText('All tasks');
    await enterTasks(page, ['Plan the move'], `${mod}+n`);
    await row(page, 'Plan the move').click();
    await enterTasks(page, ['Pack boxes', 'Book the van', 'Change address'], 'Shift+n');
    await row(page, 'Change address').click();
    await row(page, 'Book the van').click({ modifiers: [mod] }); // selected last, drawn first
    await page.keyboard.press('Tab');
    for (const title of ['Book the van', 'Change address'])
      await expect(row(page, title)).toHaveAttribute('aria-level', '3');
    const titles = page
      .getByRole('treeitem')
      .filter({ hasText: /Pack boxes|Book the van|Change address/ })
      .locator('.title');
    await expect(titles).toHaveText(['Pack boxes', 'Book the van', 'Change address']); // not a staircase
  });

  test('[CMD-13] the date, tag, move and property pickers work by keyboard', async ({ keyboardOnly: page }) => {
    await page.keyboard.press('ArrowDown'); // Todo app (a context row, [UI-43])
    await page.keyboard.press('ArrowDown'); // Evolu spike
    await page.keyboard.press('ArrowDown'); // Raw SQL WHERE through Kysely
    await expect.poll(() => activeTitle(page)).toBe('Raw SQL WHERE through Kysely');

    // Tags: # opens the picker; type a new tag and Enter creates it; Esc closes.
    await page.keyboard.press('#');
    await expect(page.getByRole('combobox', { name: 'Tags' })).toBeFocused();
    await page.keyboard.type('review');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(row(page, 'Raw SQL WHERE').getByText('#review')).toBeVisible();

    // Deadline: ⇧L, pick with arrows.
    await page.keyboard.press('Shift+L');
    await pickerOpen(page, 'Deadline');
    await page.keyboard.type('oct 10');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Raw SQL WHERE').getByText('Sat 10 Oct')).toBeVisible();

    // Any property: "." then choose the property, then the value.
    await page.keyboard.press('.');
    await pickerOpen(page, 'Set a property');
    await page.keyboard.type('energy');
    await page.keyboard.press('Enter');
    await pickerOpen(page, 'Energy');
    await page.keyboard.type('low');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toContainText('low');
    await page.keyboard.press('Escape');

    // Move: M, choose the Home task; the task is nested there.
    await page.keyboard.press('m');
    await pickerOpen(page, 'Move to…');
    await page.keyboard.type('Home');
    await expect(page.getByRole('option', { name: 'Home', exact: true })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Enter');
    await expect(toast(page)).toContainText('Move');
    await expect(page.getByText('Home', { exact: true }).first()).toBeVisible();
  });

  test('[CMD-14] the do-date picker takes natural language', async ({ keyboardOnly: page }) => {
    await openViewByKey(page, 1); // Inbox
    await expect(screenTitle(page)).toHaveText('Inbox');
    await page.keyboard.press('ArrowDown');
    // The row's data loads a moment after the view switch; until then its title is a placeholder.
    await expect.poll(() => activeTitle(page)).toMatch(/^[^…]+$/);
    const title = await activeTitle(page);
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await page.keyboard.type('tmrw');
    await expect(page.getByRole('option', { name: /Mon 28 Sep/ })).toBeVisible();
    await page.keyboard.press('Enter');
    // It's leaving the Inbox (it has a do date now), marked with where it goes ([UI-46]), and shows up in Upcoming.
    await expect(row(page, String(title))).toContainText('→ Upcoming');
    await openViewByKey(page, 3);
    await expect(row(page, String(title))).toBeVisible();
  });
});
