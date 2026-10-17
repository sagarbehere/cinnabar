// [UI-29] at scale, in a file of its own: the dataset is built in Node, so a change to the code that
// builds it chooses this test alone (ADR 058).
import { EMPTY_APP, expect, test } from './support/fixtures';
import { largeExport } from './support/dataset';
import { importFile } from './support/import';
import { mod } from './support/keys';
import { listRowCount } from './support/rows';
import { screenTitle } from './support/landmarks';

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
});
