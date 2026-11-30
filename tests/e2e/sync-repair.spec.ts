import { pastClickGuard } from './support/timing';
// Repairs of what sync can produce (ADR 086): the app shows what `maintenance()` repaired.
import { expect, test } from './support/fixtures';
import { syncedChange } from './support/device';
import { row, taskPane } from './support/rows';
import { toast } from './support/landmarks';

test.describe('repairs after a synced change', () => {
  test('[TREE-09] a loop that arrives from another device is repaired, and a toast says which task moved', async ({
    app: page,
  }) => {
    // Another device moved "Evolu spike" under its own grandchild: Evolu spike → iOS persistence test → Force-quit and reopen → Evolu spike.
    await syncedChange(page, { title: 'Evolu spike', under: 'Force-quit and reopen' });
    await expect(toast(page)).toHaveText(
      /^Moved “(Evolu spike|iOS persistence test|Force-quit and reopen)” to the top level to fix a conflict between devices\.$/,
    );
    for (const title of ['Evolu spike', 'iOS persistence test', 'Force-quit and reopen'])
      await expect(row(page, title)).toBeVisible();
  });

  test('[DATA-09] [UI-05] the repaired task is signed by the repair, and its footer says it was fixed automatically (ADR 087)', async ({
    app: page,
  }) => {
    await syncedChange(page, { title: 'Evolu spike', under: 'Force-quit and reopen' });
    await expect(toast(page)).toHaveText(/^Moved “.+” to the top level/);
    const moved = /^Moved “(.+)” to the top level/.exec((await toast(page).textContent()) ?? '');
    expect(moved).not.toBeNull();
    await page.waitForTimeout(pastClickGuard()); // [CMD-33] ADR 242: a click right after the synced change and its repair moved the rows is ignored
    await row(page, moved![1]!).click();
    await page.keyboard.press('Space');
    await expect(taskPane(page).locator('.footer')).toHaveText(/^Created .* · fixed automatically /);
  });

  test('[DATA-12] [UI-86] a value whose option another device removed shows as “Unknown option”, muted, on the chip and in the pane, which says why (ADR 087)', async ({
    app: page,
  }) => {
    await syncedChange(page, { property: 'priority', values: { options: '[]' } }); // another device removed every option
    // A select with no options once made every task query SQL SQLite refuses, which then stopped Evolu's writes (#734, fixed in 8.22.1): the refresh hung 10 s and the banner showed.
    await expect(page.getByRole('alert').filter({ hasText: 'Something went wrong' })).toHaveCount(0);
    const chip = row(page, 'Renew car insurance').locator('.chip', { hasText: 'Unknown option' });
    await expect(chip).toHaveAttribute('title', 'An option removed on another device');
    await row(page, 'Renew car insurance').click();
    await page.keyboard.press('Space');
    const value = taskPane(page).getByRole('button', { name: /Unknown option/ });
    await expect(value).toHaveText('Unknown optionAn option removed on another device'); // the chip's tooltip, as text
  });
});
