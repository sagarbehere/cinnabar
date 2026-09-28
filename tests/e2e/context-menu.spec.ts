import type { Page } from '@playwright/test';
import { expect, pickerOpen, row, test } from './support';

const menu = (page: Page) => page.getByRole('menu', { name: 'Task actions' });

test.describe('right-click menu', () => {
  test('[UI-50] right-clicking a row selects it and offers New task below, New subtask and Delete, with their keys', async ({ app: page }) => {
    const task = row(page, 'Send invoice');
    await task.click({ button: 'right' });
    // (While the menu is open, the list is hidden from assistive tech, so check the row's class.)
    await expect(page.locator('.row.selected', { hasText: 'Send invoice' })).toBeVisible();
    await expect(menu(page).getByRole('menuitem')).toHaveText([/New task below\s*N/, /New subtask\s*⇧N/, /Delete\s*⌫/]);
    await menu(page).getByRole('menuitem', { name: /New subtask/ }).click();
    await pickerOpen(page, 'New subtask');
    await page.keyboard.type('Attach receipt');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Attach receipt')).toBeVisible();
  });

  test('[UI-50] inside a selection of several tasks the menu offers only Delete for all of them', async ({ app: page }) => {
    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await row(page, 'Send invoice').click({ button: 'right' });
    await expect(menu(page).getByRole('menuitem')).toHaveText([/Delete 2 tasks\s*⌫/]);
    await menu(page).getByRole('menuitem').click();
    await expect(page.getByRole('status')).toContainText('Deleted 2 tasks');
    await expect(row(page, 'Pay property tax')).toHaveCount(0);
  });

  test('[UI-50] right-clicking outside the rows opens nothing, and Esc closes the menu', async ({ app: page }) => {
    await page.getByRole('button', { name: 'New to-do' }).click({ button: 'right' });
    await expect(menu(page)).toHaveCount(0);
    await row(page, 'Send invoice').click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible();
  });
});
