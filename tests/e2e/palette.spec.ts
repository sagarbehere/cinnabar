import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { syncedChange } from './support/device';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row } from './support/rows';
import { shownKeys } from './support/shown-keys';
import { screenTitle } from './support/landmarks';
import { openViewByKey } from './support/screens';

const k = (keys: string) => shownKeys(keys);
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
    for (const name of [
      /^Jump to pinned view/,
      /^Inherited by subtasks/,
      /^Set week start/,
      /^Move selection/,
      /^New property/,
      /^Import data/,
    ]) {
      await expect(option(page, name)).toHaveCount(0);
    }
  });

  test('[CMD-31] typing adds matching views and tasks below the commands; pinned views show their key', async ({
    app: page,
  }) => {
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
    await expect(screenTitle(page)).toHaveText(/Someday/);
  });
});

test.describe('a picker’s tasks changed on another device', () => {
  // R-11: what a picker lists is reloaded by the refresh while it's open (ADR 057).
  test('[CMD-31] the palette shows a task renamed elsewhere while it is open', async ({ app: page }) => {
    await openPalette(page);
    await page.keyboard.type('dentist');
    await expect(option(page, /^Book dentist/)).toBeVisible();
    await syncedChange(page, { values: { title: 'Book the dentist again' } });
    await expect(option(page, /^Book the dentist again/)).toBeVisible();
    await expect(option(page, /^Book dentist/)).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Command palette' })).toHaveValue('dentist'); // [UI-53]
  });

  test('[CMD-11] "Move to…" shows a task renamed elsewhere while it is open', async ({ app: page }) => {
    await openViewByKey(page, 7);
    await expect(screenTitle(page)).toHaveText('All tasks'); // its row, not the last view's: the switch is queued, and ends that one's selection
    await row(page, 'Clean up photo library').click();
    await page.keyboard.press('m');
    await pickerOpen(page, 'Move to…');
    await page.keyboard.type('property tax'); // an open task: "Move to…" lists only those
    await expect(option(page, /^Pay property tax/)).toBeVisible();
    await syncedChange(page, { title: 'Pay property tax', values: { title: 'Pay the property tax' } });
    await expect(option(page, /^Pay the property tax/)).toBeVisible();
    await expect(option(page, /^Pay property tax/)).toHaveCount(0);
  });
});
