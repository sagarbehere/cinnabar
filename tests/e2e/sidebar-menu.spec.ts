import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pickerOpen, pinAsView } from './support/entry';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { row } from './support/rows';

const menu = (page: Page) => page.getByRole('menu', { name: 'View actions' });
const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Views' });
// (While a menu is open, the rest of the page is hidden from assistive tech, so find the title by its tag.)
const heading = (page: Page) => page.locator('h1');

/** Pins "Send invoice" as a view in the group "Pinned", then goes back to Upcoming. */
async function pinSendInvoice(page: Page) {
  await pinAsView(page, 'Send invoice', 'Pinned');
  await sidebar(page).getByRole('button', { name: /^Upcoming/ }).click();
  await expect(heading(page)).toHaveText('Upcoming');
}

test.describe('sidebar menu', () => {
  test('[UI-57] a built-in view offers Edit view…, Reset view to default, Unpin and Delete, and right-clicking opens it', async ({ app: page }) => {
    await sidebar(page).getByRole('button', { name: /^Upcoming/ }).click({ button: 'right' });
    await expect(heading(page)).toHaveText('Upcoming');
    await expect(menu(page).getByRole('menuitem')).toHaveText(['Edit view…', 'Reset view to default', 'Unpin from sidebar', 'Delete view']);
    await menu(page).getByRole('menuitem', { name: 'Edit view…' }).click();
    await expect(page.getByRole('form', { name: 'Edit view' }).getByRole('textbox', { name: 'View name' })).toHaveValue('Upcoming');
  });

  test('[UI-57] [VIEW-16] a view you made: Unpin from sidebar keeps the view, Pin to sidebar puts it back', async ({ app: page }) => {
    await pinSendInvoice(page);
    const link = sidebar(page).getByRole('button', { name: /^Send invoice/ });
    await link.click({ button: 'right' });
    await expect(heading(page)).toHaveText('Send invoice');
    await expect(menu(page).getByRole('menuitem')).toHaveText(['Edit view…', 'Unpin from sidebar', 'Delete view']);
    await menu(page).getByRole('menuitem', { name: 'Unpin from sidebar' }).click();
    await expect(link).toHaveCount(0);
    await expect(sidebar(page).getByText('Pinned')).toHaveCount(0); // an empty group isn't shown
    await expect(heading(page)).toHaveText('Send invoice'); // still open, and still a view

    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.type('Pin to sidebar');
    await page.keyboard.press('Enter');
    await expect(link).toBeVisible();
  });

  test('[UI-57] Delete view removes a view you made; the task stays', async ({ app: page }) => {
    await pinSendInvoice(page);
    const link = sidebar(page).getByRole('button', { name: /^Send invoice/ });
    await link.click({ button: 'right' });
    await menu(page).getByRole('menuitem', { name: 'Delete view' }).click();
    await expect(link).toHaveCount(0);
    await sidebar(page).getByRole('button', { name: /^Today/ }).click();
    await expect(row(page, 'Send invoice')).toBeVisible();
  });

  test('[UI-57] right-clicking the sidebar outside a view opens nothing; Esc closes the menu', async ({ app: page }) => {
    await pinSendInvoice(page);
    await sidebar(page).getByText('Pinned').click({ button: 'right' });
    await expect(menu(page)).toHaveCount(0);
    await sidebar(page).getByRole('button', { name: /^Today/ }).click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
  });

  test('[UI-57] [UI-67] a right-click while the view editor holds changes asks first and shows no menu, after Keep editing or Discard either (OQ-23)', async ({ app: page }) => {
    await page.keyboard.press('/'); // Today's editor
    const text = page.getByRole('form', { name: 'Edit view' }).getByRole('textbox', { name: 'Filter text' });
    await text.fill('open & #calls');
    const question = page.getByRole('alertdialog', { name: 'Unsaved changes' });
    const upcoming = sidebar(page).getByRole('button', { name: /^Upcoming/ });

    await upcoming.click({ button: 'right' });
    await expect(question).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await queueIdle(page);
    await expect(menu(page)).toHaveCount(0);
    await text.press('End');
    await page.keyboard.type(' & open'); // the keys reach the field: no menu holds them
    await expect(text).toHaveValue('open & #calls & open');

    await upcoming.click({ button: 'right' });
    await question.getByRole('button', { name: 'Discard' }).click();
    await expect(heading(page)).toHaveText('Upcoming');
    await queueIdle(page);
    await expect(menu(page)).toHaveCount(0);
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.press('Escape');

    await upcoming.click({ button: 'right' }); // with the question answered, the menu is the view's again
    await expect(menu(page).getByRole('menuitem')).toHaveText(['Edit view…', 'Reset view to default', 'Unpin from sidebar', 'Delete view']);
  });
});
