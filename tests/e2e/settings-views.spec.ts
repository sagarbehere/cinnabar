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
    await expect(settings(page).locator('h2')).toHaveText(['Yours', 'Built-in']); // like Properties ([PROP-19])
    await expect(settings(page).locator('h3')).toHaveText(['Admin']); // each sidebar group under Yours
    await expect(groups.first()).toContainText('open · under:"Send invoice"');
    await expect(settings(page)).not.toContainText('Views you make appear here');
    // Built-in views can also be reset ([VIEW-02]).
    const today = groups.last().getByLabel('Today', { exact: true });
    await expect(today.getByRole('button')).toHaveText(['Edit', 'Reset', 'Delete']);
    await expect(today.getByRole('switch')).toBeChecked();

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
    await sidebar(page).getByRole('button', { name: /^Upcoming/ }).click();
    await page.keyboard.press('/');
    const editor = page.getByRole('form', { name: 'Edit view' });
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & do > today & #work');
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(page.getByTitle(/^Filter:/)).toHaveAttribute('title', /#work/);
    await openViews(page);
    await settings(page).getByRole('button', { name: 'Reset Upcoming' }).click();
    await expect(settings(page).getByLabel('Upcoming', { exact: true })).not.toContainText('#work');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.getByTitle(/^Filter:/)).not.toHaveAttribute('title', /#work/);
  });


  test('[VIEW-02] a built-in view can be deleted (its tasks stay) and Restore brings it back', async ({ app: page }) => {
    const inboxLink = sidebar(page).getByRole('button', { name: /^Inbox/ });
    await inboxLink.click({ button: 'right' });
    await page.getByRole('menu', { name: 'View actions' }).getByRole('menuitem', { name: 'Delete view' }).click();
    await expect(inboxLink).toHaveCount(0);
    await expect(page.locator('h1')).not.toHaveText('Inbox'); // another view is shown
    // Its tasks aren't deleted: an Inbox capture still shows in Anytime.
    await sidebar(page).getByRole('button', { name: /^Anytime/ }).click();
    await expect(row(page, 'Buy printer paper')).toBeVisible();

    await openViews(page);
    await expect(settings(page).getByRole('button', { name: 'Delete Inbox' })).toHaveCount(0);
    await settings(page).getByRole('button', { name: 'Restore built-in views' }).click();
    await expect(settings(page).getByRole('button', { name: 'Delete Inbox' })).toBeVisible();
    await expect(inboxLink).toBeVisible();
  });
});

test('[UI-64] the Settings tabs stay in place whichever section is open', async ({ app: page }) => {
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+,`);
  await expect(settings(page).getByRole('heading', { level: 1 })).toHaveText('Settings');
  const tabs = page.getByRole('navigation', { name: 'Settings sections' });
  const where = async () => (await tabs.getByRole('button', { name: 'General' }).boundingBox())?.x;
  const first = await where();
  for (const name of ['Views', 'Properties', 'Data', 'General']) {
    await tabs.getByRole('button', { name }).click();
    await expect(tabs.getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
    expect(await where(), name).toBe(first);
  }
});
