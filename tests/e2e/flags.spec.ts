import type { Page } from '@playwright/test';
import { palette } from './support/entry';
import { expect, openApp, test } from './support/fixtures';
import { mod } from './support/keys';
import { screenTitle } from './support/landmarks';
import { row, taskPane, pointerAway } from './support/rows';
import { pastCountdown, SHORT_LINGER } from './support/timing';
import { openViewByKey } from './support/screens';

// ADR 151: Inbox and Someday for several tasks, from the palette ([CMD-52]), the pane ([UI-51]) and the menu
// ([UI-50], [CMD-18]); the choice to follow the parent names what it gives ([UI-44]).
const LINGER = SHORT_LINGER;

async function inbox(page: Page) {
  await openApp(page, { linger: LINGER });
  await openViewByKey(page, 1);
  await expect(screenTitle(page)).toHaveText('Inbox');
  await expect(row(page, 'Buy printer paper')).toBeVisible(); // the fixture's two Inbox tasks
  await expect(row(page, 'Look into standing desks')).toBeVisible();
}

test.describe('Inbox and Someday for several tasks', () => {
  test('[CMD-52] by keyboard: ⌘A, then “Inbox: no” in ⌘K takes them all out of the Inbox; ⌘Z brings them back', async ({
    page,
  }) => {
    await inbox(page);
    await page.getByRole('tree').focus();
    await page.keyboard.press(`${mod}+a`);
    await palette(page, 'Inbox: no');
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Buy printer paper')).toHaveCount(0, { timeout: pastCountdown(LINGER) });
    await expect(row(page, 'Look into standing desks')).toHaveCount(0);
    await page.keyboard.press(`${mod}+z`);
    await expect(row(page, 'Buy printer paper')).toBeVisible();
  });

  test('[UI-51] the pane for several tasks has Inbox and Someday menus; choosing No takes them out', async ({
    page,
  }) => {
    await inbox(page);
    await row(page, 'Buy printer paper').click();
    await row(page, 'Look into standing desks').click({ modifiers: ['Shift'] });
    await page.getByRole('tree').focus();
    await page.keyboard.press('Space');
    const pane = taskPane(page);
    await expect(pane).toContainText('2 tasks selected');
    const menu = pane.getByRole('combobox', { name: /Inbox/ });
    await expect(menu).toHaveValue('yes'); // both hold Inbox: yes
    await expect(menu.locator('option')).toHaveText(['Yes', 'No', 'As parent']);
    await menu.selectOption('no');
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Buy printer paper')).toHaveCount(0, { timeout: pastCountdown(LINGER) });
    await expect(row(page, 'Look into standing desks')).toHaveCount(0);
  });

  test('[UI-50] [CMD-18] the right-click menu offers Mark processed, with its key', async ({ page }) => {
    await inbox(page);
    await row(page, 'Buy printer paper').click({ button: 'right' });
    const item = page.getByRole('menuitem', { name: /Mark processed/ });
    await expect(item).toContainText('E');
    await item.click();
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Buy printer paper')).toHaveCount(0, { timeout: pastCountdown(LINGER) });
  });
});
