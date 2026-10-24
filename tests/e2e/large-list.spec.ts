// [UI-29] at scale, in a file of its own: the dataset is built in Node, so a change to the code that
// builds it chooses this test alone (ADR 058).
import { EMPTY_APP, expect, test } from './support/fixtures';
import { largeExport } from './support/dataset';
import { importFile } from './support/import';
import { mod } from './support/keys';
import { listRowCount } from './support/rows';
import { screenTitle } from './support/landmarks';
import { palette } from './support/entry';

test.describe('scale', () => {
  test('[UI-29] the list is virtualized', async ({ page }) => {
    const file = await largeExport(2000); // built through core in Node, loaded through import (ADR 056)
    await page.goto(EMPTY_APP);
    await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
    await importFile(page, file);
    await page.keyboard.press('Escape'); // back from Settings to the list
    await page.keyboard.press(`${mod}+5`); // Someday: few; Anytime (⌘4) has many tasks without a do date
    await page.keyboard.press(`${mod}+4`);
    await expect(screenTitle(page)).toHaveText('Anytime');
    // The heading changes a moment before the new list loads: wait for the rows.
    const total = () => listRowCount(page);
    await expect.poll(total, { timeout: 15_000 }).toBeGreaterThan(900); // 979 rows in Anytime from the 2,000-task seed
    expect(await page.getByRole('treeitem').count()).toBeLessThan(80); // only about a screenful is in the DOM
  });

  test('[UI-94] a larger text size makes the whole list taller, the rows not yet drawn included', async ({ page }) => {
    await page.goto(EMPTY_APP);
    await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
    await importFile(page, await largeExport(2000));
    await page.keyboard.press('Escape');
    await page.keyboard.press(`${mod}+4`);
    await expect.poll(() => listRowCount(page), { timeout: 15_000 }).toBeGreaterThan(900);
    const height = () => page.locator('.scroller').evaluate((el) => el.scrollHeight);
    const before = await height();
    for (let i = 0; i < 5; i++) await palette(page, 'Larger text'); // 17px to 22px: a 43px row becomes 56px
    await expect.poll(height).toBeGreaterThan(before * 1.25); // estimated at the old size, it would grow by a screenful's rows only
  });
});
