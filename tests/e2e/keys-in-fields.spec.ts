// [CMD-28] Keys typed into a text field only edit the text, never reach the list's shortcuts;
// Esc closes the innermost thing only.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { entryOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';

const count = (page: Page) => page.getByRole('treeitem').count();
const SHORTCUTS = ['n', 'x', 'e', 'Backspace', 'Delete', `${mod}+a`];

async function pressAll(page: Page) {
  for (const k of SHORTCUTS) await page.keyboard.press(k);
}

test.describe('shortcut keys inside text fields', () => {
  test('[CMD-28] detail pane notes', async ({ app: page }) => {
    const before = await count(page);
    await row(page, 'Send invoice').dblclick();
    const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
    await notes.click();
    await pressAll(page);
    await expect(page.getByRole('treeitem')).toHaveCount(before); // nothing created or deleted
    await expect(row(page, 'Send invoice').getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.entry-input')).toHaveCount(0);
  });

  test('[CMD-28] detail pane title', async ({ app: page }) => {
    const before = await count(page);
    await row(page, 'Send invoice').dblclick();
    const title = taskPane(page).getByRole('textbox', { name: 'Title' });
    await title.click();
    await pressAll(page);
    await expect(page.getByRole('treeitem')).toHaveCount(before);
  });

  test('[CMD-28] inline rename: Esc cancels only the rename', async ({ app: page }) => {
    await row(page, 'Send invoice').dblclick(); // pane open too
    await page.getByRole('tree').focus();
    await page.keyboard.press('Enter');
    const input = page.getByRole('tree').getByRole('combobox', { name: 'Title' });
    await input.fill('Nope');
    await pressAll(page);
    await page.keyboard.press('Escape');
    await expect(input).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible(); // not renamed, not deleted
    await expect(page.getByLabel('Task details')).toBeVisible(); // the pane stays
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
  });

  test('[CMD-28] entry row: shortcut letters are just text', async ({ app: page }) => {
    const before = await count(page);
    await row(page, 'Send invoice').click();
    await page.keyboard.press('n');
    const input = await entryOpen(page);
    await pressAll(page);
    await expect(page.getByRole('treeitem')).toHaveCount(before);
    await expect(input).toBeFocused();
  });

  test('[CMD-28] view editor: shortcut keys and Esc in the name field', async ({ app: page }) => {
    const before = await count(page);
    await page.getByRole('button', { name: 'New view' }).click();
    const name = page.getByRole('form', { name: 'New view' }).getByRole('textbox', { name: 'View name' });
    await expect(name).toBeFocused();
    await pressAll(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today');
    await expect(page.getByRole('treeitem')).toHaveCount(before);
  });

  test('[CMD-28] picker: letters filter, Esc closes only the picker', async ({ app: page }) => {
    await row(page, 'Send invoice').dblclick();
    await page.getByRole('tree').focus();
    await page.keyboard.press('d');
    await expect(page.getByRole('combobox', { name: 'Do date' })).toBeFocused();
    await pressAll(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('combobox', { name: 'Do date' })).toHaveCount(0);
    await expect(page.getByLabel('Task details')).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
  });
});
