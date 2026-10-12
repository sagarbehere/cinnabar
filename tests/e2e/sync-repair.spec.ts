// Repairs of what sync can produce (ADR 086): the app shows what `maintenance()` repaired.
import { expect, test } from './support/fixtures';
import { syncedChange } from './support/device';
import { row, taskPane } from './support/rows';

test.describe('repairs after a synced change', () => {
  test('[TREE-09] a loop that arrives from another device is repaired, and a toast says which task moved', async ({ app: page }) => {
    // Another device moved "Evolu spike" under its own grandchild: Evolu spike → iOS persistence test → Force-quit and reopen → Evolu spike.
    await syncedChange(page, { title: 'Evolu spike', under: 'Force-quit and reopen' });
    await expect(page.getByRole('status')).toHaveText(/^Moved “(Evolu spike|iOS persistence test|Force-quit and reopen)” to the top level to fix a conflict between devices\.$/);
    for (const title of ['Evolu spike', 'iOS persistence test', 'Force-quit and reopen']) await expect(row(page, title)).toBeVisible();
  });

  test('[DATA-09] [UI-05] the repaired task is signed by the repair, and its footer says it was fixed automatically (ADR 087)', async ({ app: page }) => {
    await syncedChange(page, { title: 'Evolu spike', under: 'Force-quit and reopen' });
    await expect(page.getByRole('status')).toHaveText(/^Moved “.+” to the top level/);
    const moved = /^Moved “(.+)” to the top level/.exec(await page.getByRole('status').textContent() ?? '');
    expect(moved).not.toBeNull();
    await row(page, moved![1]!).click();
    await page.keyboard.press('Space');
    await expect(taskPane(page).locator('.footer')).toHaveText(/^Created .* · fixed automatically /);
  });
});
