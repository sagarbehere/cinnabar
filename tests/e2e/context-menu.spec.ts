import type { Page } from '@playwright/test';
import { formatKeys } from '../../packages/core/src/commands/registry';
import { enterTasks, expect, row, test } from './support';

// The menu shows each key the way this platform writes it (⇧N and ⌫ on macOS, Shift+N and Backspace elsewhere).
const key = (keys: string) => formatKeys(keys, process.platform === 'darwin' ? 'mac' : 'other').replace(/\+/g, '\\+');
const menu = (page: Page) => page.getByRole('menu', { name: 'Task actions' });

test.describe('right-click menu', () => {
  test('[UI-50] right-clicking a row selects it and offers New task below, New subtask and Delete, with their keys', async ({ app: page }) => {
    const task = row(page, 'Send invoice');
    await task.click({ button: 'right' });
    // (While the menu is open, the list is hidden from assistive tech, so check the row's class.)
    await expect(page.locator('.row.selected', { hasText: 'Send invoice' })).toBeVisible();
    await expect(menu(page).getByRole('menuitem')).toHaveText([/New task below\s*N/, new RegExp(`New subtask\\s*${key('Shift+N')}`), new RegExp(`Delete\\s*${key('Backspace')}`)]);
    await menu(page).getByRole('menuitem', { name: /New subtask/ }).click();
    await enterTasks(page, ['Attach receipt']); // [CMD-27] the entry row opens under it
    await expect(row(page, 'Attach receipt')).toHaveAttribute('aria-level', '3');
  });

  test('[UI-50] inside a selection of several tasks the menu offers only Delete for all of them', async ({ app: page }) => {
    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await row(page, 'Send invoice').click({ button: 'right' });
    await expect(menu(page).getByRole('menuitem')).toHaveText([new RegExp(`Delete 2 tasks\\s*${key('Backspace')}`)]);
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
