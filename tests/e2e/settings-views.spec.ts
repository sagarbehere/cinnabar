import type { Page } from '@playwright/test';
import { expect, pickerOpen, row, test } from './support';

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Views' });
const settings = (page: Page) => page.getByRole('region', { name: 'Settings' });

async function pin(page: Page, title: string) {
  await row(page, title).click({ button: 'right' });
  await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
  await pickerOpen(page, 'Pin as view');
  await page.keyboard.type('Admin');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await sidebar(page).getByRole('button', { name: /^Today/ }).click();
}

async function openViews(page: Page) {
  await sidebar(page).getByRole('button', { name: 'Settings' }).click();
  await settings(page).getByRole('button', { name: 'Views', exact: true }).click();
}

test.describe('Settings → Views', () => {
  test('[UI-58] lists your views by group, unpinned ones too, then the built-in ones', async ({ app: page }) => {
    await openViews(page);
    await expect(settings(page)).toContainText('Views you make appear here');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await pin(page, 'Send invoice');
    await pin(page, 'Pay property tax');
    await openViews(page);
    const groups = settings(page).getByRole('region');
    await expect(groups.locator('h2')).toHaveText(['Admin', 'Built-in · always in the sidebar']);
    await expect(groups.first()).toContainText('open · under:"Send invoice"');
    await expect(settings(page)).not.toContainText('Views you make appear here');
    // Built-in views can be edited and reset, never unpinned or deleted.
    const today = groups.last().getByLabel('Today', { exact: true });
    await expect(today.getByRole('button')).toHaveText(['Edit', 'Reset']);
    await expect(today.getByRole('switch')).toHaveCount(0);

    // Unpinning keeps the view listed; the switch puts it back.
    const toggle = settings(page).getByRole('switch', { name: 'Send invoice in sidebar' });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(sidebar(page).getByRole('button', { name: /^Send invoice/ })).toHaveCount(0);
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(sidebar(page).getByRole('button', { name: /^Send invoice/ })).toBeVisible();
  });

  test('[UI-58] Edit opens the view and its editor; Delete removes the view, and Undo brings it back', async ({ app: page }) => {
    await pin(page, 'Send invoice');
    await openViews(page);
    await settings(page).getByRole('button', { name: 'Edit Send invoice' }).click();
    const editor = page.getByRole('form', { name: 'Edit view' });
    await expect(editor.getByRole('textbox', { name: 'View name' })).toHaveValue('Send invoice');
    await editor.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Send invoice');

    await openViews(page);
    await settings(page).getByRole('button', { name: 'Delete Send invoice' }).click();
    await expect(settings(page).getByRole('button', { name: 'Delete Send invoice' })).toHaveCount(0);
    await expect(sidebar(page).getByRole('button', { name: /^Send invoice/ })).toHaveCount(0);
    await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
    await expect(settings(page).getByRole('button', { name: 'Delete Send invoice' })).toBeVisible();
  });

  test('[UI-58] Reset restores a built-in view’s filter', async ({ app: page }) => {
    await sidebar(page).getByRole('button', { name: /^This week/ }).click();
    await page.keyboard.press('/');
    const editor = page.getByRole('form', { name: 'Edit view' });
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & do in this_week & #work');
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(page.getByTitle(/^Filter:/)).toHaveAttribute('title', /#work/);
    await openViews(page);
    await settings(page).getByRole('button', { name: 'Reset This week' }).click();
    await expect(settings(page).getByLabel('This week', { exact: true })).not.toContainText('#work');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.getByTitle(/^Filter:/)).not.toHaveAttribute('title', /#work/);
  });

});
