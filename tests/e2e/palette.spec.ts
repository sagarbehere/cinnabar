import type { Page } from '@playwright/test';
import { formatKeys } from '../../packages/core/src/commands/registry';
import { expect, pickerOpen, test } from './support';

const k = (keys: string) => formatKeys(keys, process.platform === 'darwin' ? 'mac' : 'other');
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const sections = (page: Page) => page.locator('.pk-dialog .pk-group');
const option = (page: Page, name: RegExp) => page.getByRole('option', { name });

async function openPalette(page: Page) {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
}

test.describe('command palette', () => {
  test('[CMD-31] with nothing typed it lists only commands that run as they are', async ({ app: page }) => {
    await openPalette(page);
    await expect(sections(page)).toHaveText(['Commands']);
    await expect(option(page, /^New task(?! at)/)).toContainText(k('Mod+N'));
    await expect(option(page, /^Settings…/)).toBeVisible();
    for (const name of [/^Jump to pinned view/, /^Inherited by subtasks/, /^Set week start/, /^Move selection/, /^New property/, /^Import data/]) {
      await expect(option(page, name)).toHaveCount(0);
    }
  });

  test('[CMD-31] typing adds matching views and tasks below the commands; pinned views show their key', async ({ app: page }) => {
    await openPalette(page);
    await page.keyboard.type('tod');
    await expect(sections(page)).toHaveText(['Views', 'Tasks']); // no command matches "tod"
    await expect(option(page, /^Today/)).toContainText(k('Mod+2'));
    await expect(option(page, /^Todo app/)).toBeVisible();

    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('in'); // "Settings…", the Inbox and many tasks
    await expect(sections(page)).toHaveText(['Commands', 'Views', 'Tasks']);
    await expect(option(page, /^Inbox/)).toBeVisible();
    await expect(option(page, /^Send invoice/)).toBeVisible();

    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('e'); // matches most commands and tasks: each section still gets its own room
    await expect(sections(page)).toHaveText(['Commands', 'Views', 'Tasks']);
  });

  test('[CMD-31] choosing a view opens it', async ({ app: page }) => {
    await openPalette(page);
    await page.keyboard.type('someday');
    await expect(option(page, /^Someday/)).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Someday/);
  });
});
