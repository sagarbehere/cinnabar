import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane as pane, pointerAway } from './support/rows';
import { pastCountdown, SHORT_LINGER } from './support/timing';

const LINGER = SHORT_LINGER;

const open = (page: Page) => openApp(page, { linger: LINGER });
/** The ids of the rows after the given one, in list order. */
const idsAfter = (page: Page, title: string) =>
  row(page, title).evaluate((el) => {
    const ids = [...document.querySelectorAll('[role=treeitem]')].map((r) => r.id);
    return ids.slice(ids.indexOf(el.id) + 1);
  });
const paneTitle = (page: Page) => pane(page).getByRole('textbox', { name: 'Title' });

test.describe('selection follows the list', () => {
  test('[UI-48] when a completed task leaves, the pane closes and the next row is selected', async ({ page }) => {
    await open(page);
    const title = 'Call electrician about the inverter';
    const [next, afterNext] = await idsAfter(page, title);
    await row(page, title).dblclick();
    await expect(paneTitle(page)).toHaveValue(title);
    await row(page, title).getByRole('checkbox').click();
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, title)).toHaveCount(0, { timeout: pastCountdown(LINGER) });
    await expect(pane(page)).toHaveCount(0);
    await expect(page.locator(`#${next}`)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown'); // the cursor carries on from there
    await expect(page.getByRole('tree')).toHaveAttribute('aria-activedescendant', String(afterNext));
  });

  test('[UI-48] moving the selected task to another view closes the pane at once', async ({ page }) => {
    await open(page);
    const title = 'Call electrician about the inverter';
    const [next] = await idsAfter(page, title);
    await row(page, title).dblclick();
    await expect(pane(page)).toBeVisible();
    await page.keyboard.press('m');
    await pickerOpen(page, 'Move to…');
    await page.keyboard.type('Someday');
    await expect(page.getByRole('option', { name: 'Someday', exact: true })).toHaveAttribute('data-highlighted', ''); // not a stale match
    await page.keyboard.press('Enter');
    await expect(row(page, title)).toHaveCount(0);
    await expect(pane(page)).toHaveCount(0);
    await expect(page.locator(`#${next}`)).toHaveAttribute('aria-selected', 'true');
  });

  test('[UI-48] deleting the selected task selects the next row', async ({ page }) => {
    await open(page);
    const title = 'Call electrician about the inverter';
    const [next] = await idsAfter(page, title);
    await row(page, title).dblclick();
    await expect(pane(page)).toBeVisible();
    await page.getByRole('tree').focus();
    await page.keyboard.press('Backspace'); // [CMD-23]
    await expect(row(page, title)).toHaveCount(0);
    await expect(pane(page)).toHaveCount(0);
    await expect(page.locator(`#${next}`)).toHaveAttribute('aria-selected', 'true');
  });

  test("[UI-48] a task opened from the palette that isn't in the view stays open", async ({ page }) => {
    await open(page); // Today
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page, 'Command palette');
    await page.keyboard.type('Learn Rust');
    await expect(page.getByRole('option', { name: 'Learn Rust properly' })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Enter');
    await expect(paneTitle(page)).toHaveValue('Learn Rust properly');
    await page.waitForTimeout(LINGER * 2);
    await expect(paneTitle(page)).toHaveValue('Learn Rust properly');
  });
});
