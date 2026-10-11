import { expect, test } from './support/fixtures';
import { enterTasks } from './support/entry';
import { row } from './support/rows';

test.describe('today', () => {
  test('[DATA-03] with ?today=, a new task is created on that day, so “created = today” finds it (ADR 073)', async ({ app: page }) => {
    await enterTasks(page, ['Water the plants'], 'n'); // the fixture's today is Sun 27 Sep 2026, not the real date
    await page.keyboard.press('f');
    await page.keyboard.type('created = today');
    await expect(row(page, 'Water the plants')).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0); // the seed's tasks were created before
  });
});
