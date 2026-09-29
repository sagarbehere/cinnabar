import type { Page } from '@playwright/test';
import { expect, pickerOpen, row, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const menu = (page: Page) => page.getByRole('menu', { name: 'View actions' });
const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Views' });
// (While a menu is open, the rest of the page is hidden from assistive tech, so find the title by its tag.)
const heading = (page: Page) => page.locator('h1');

/** Pins "Send invoice" as a view in the group "Pinned", then goes back to Upcoming. */
async function pinSendInvoice(page: Page) {
  await row(page, 'Send invoice').click({ button: 'right' });
  await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
  await pickerOpen(page, 'Pin as view');
  await page.keyboard.type('Pinned');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Send invoice');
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
});
