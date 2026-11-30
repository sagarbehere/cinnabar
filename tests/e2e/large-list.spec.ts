// [UI-29] at scale, in a file of its own: the dataset is built in Node, so a change to the code that
// builds it chooses this test alone (ADR 058).
import type { Page } from '@playwright/test';
import { EMPTY_APP, expect, test, loadPage } from './support/fixtures';
import { framesPass, within } from './support/timing';
import { largeExport } from './support/dataset';
import { importFile } from './support/import';
import { mod } from './support/keys';
import { listRowCount, row, taskTitleAt } from './support/rows';
import { screenTitle, sidebar, viewsBack } from './support/landmarks';
import { palette, pickerOpen, quickAddField, quickAddSheet } from './support/entry';
import { openView, openViewByKey } from './support/screens';

/** Anytime on the 2,000-task seed (979 rows, a few drawn): the list's whole height, as the virtualizer lays it out. */
async function anytimeAt2000(page: Page): Promise<() => Promise<number>> {
  await loadPage(page, EMPTY_APP);
  await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
  await importFile(page, await largeExport(2000));
  await page.keyboard.press('Escape');
  await openViewByKey(page, 4);
  await expect.poll(() => listRowCount(page, 'Anytime'), within(15_000)).toBeGreaterThan(900);
  return () => page.locator('.scroller').evaluate((el) => el.scrollHeight);
}

/** [UI-55] ADR 239: how far down the list the selected row's top is, as a share of the list's height. */
const selectedAt = (page: Page) =>
  page.locator('.scroller').evaluate((el) => {
    const box = el.getBoundingClientRect();
    const r = el.querySelector('[role="treeitem"][aria-selected="true"]')?.getBoundingClientRect();
    return r ? (r.top - box.top) / box.height : null;
  });

/** Chooses `title` in Quick find, as a person does. */
async function quickFind(page: Page, title: string) {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await page.keyboard.type(title);
  await expect(page.getByRole('option', { name: title, exact: true })).toBeVisible();
  await page.keyboard.press('Enter');
}

test.describe('scale', () => {
  test('[UI-25] ADR 187 point 4: on the phone a task added from the sheet, placed rows down past the screen, is scrolled to, selected and ringed once the sheet closes', async ({
    page,
  }) => {
    await anytimeAt2000(page);
    await page.setViewportSize({ width: 393, height: 659 });
    await expect(page.locator('html')).toHaveAttribute('data-arrangement', 'phone');
    await expect(row(page, 'Seen once made')).toHaveCount(0);
    await page.getByRole('button', { name: 'New task' }).click(); // the floating +
    await expect(quickAddField(page)).toBeFocused();
    await page.keyboard.type('Seen once made');
    await quickAddSheet(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(quickAddSheet(page)).toBeHidden();
    const made = row(page, 'Seen once made');
    await expect(made).toBeInViewport();
    await expect(made).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.slot.just-made')).toHaveCount(1); // ringed for a moment
    await expect(page.locator('.slot.just-made')).toHaveCount(0, within(5_000));
  });

  test('[UI-56] [UI-83] the iPhone check’s P3: the views screen over a long list draws no more of its rows (each measured 0 while hidden, about 900 were drawn at 10,000 tasks)', async ({
    page,
  }) => {
    await anytimeAt2000(page);
    await page.setViewportSize({ width: 393, height: 659 }); // the phone's arrangement: the views screen over the list
    await expect(page.locator('html')).toHaveAttribute('data-arrangement', 'phone');
    await page.evaluate(() => {
      const w = window as unknown as { mostRows: number };
      w.mostRows = 0;
      new MutationObserver(
        () => void (w.mostRows = Math.max(w.mostRows, document.querySelectorAll('[role=treeitem]').length)),
      ).observe(document.body, { childList: true, subtree: true });
    });
    await viewsBack(page).click();
    await expect(sidebar(page)).toBeVisible();
    await expect(page.getByRole('treeitem')).toHaveCount(0);
    await framesPass(page, 2); // the frames the extra rows would be drawn in (review F3 of 11e14ae)
    expect(await page.evaluate(() => (window as unknown as { mostRows: number }).mostRows)).toBeLessThan(80);
    await openView(page, 'Anytime'); // and back: a screenful again
    await expect(screenTitle(page)).toHaveText('Anytime');
    await expect.poll(() => page.getByRole('treeitem').count()).toBeGreaterThan(5);
    expect(await page.getByRole('treeitem').count()).toBeLessThan(80);
  });

  test('[UI-29] the list is virtualized', async ({ page }) => {
    const file = await largeExport(2000); // built through core in Node, loaded through import (ADR 056)
    await loadPage(page, EMPTY_APP);
    await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
    await importFile(page, file);
    await page.keyboard.press('Escape'); // back from Settings to the list
    await openViewByKey(page, 5); // Someday: few; Anytime (⌘4) has many tasks without a do date
    await openViewByKey(page, 4);
    await expect(screenTitle(page)).toHaveText('Anytime');
    // The heading changes a moment before the new list loads: wait for the rows.
    const total = () => listRowCount(page, 'Anytime');
    await expect.poll(total, within(15_000)).toBeGreaterThan(900); // 979 rows in Anytime from the 2,000-task seed
    expect(await page.getByRole('treeitem').count()).toBeLessThan(80); // only about a screenful is in the DOM
  });

  test('[UI-94] a larger text size makes the whole list taller, the rows not yet drawn included', async ({ page }) => {
    const height = await anytimeAt2000(page);
    const before = await height();
    for (let i = 0; i < 5; i++) await palette(page, 'Larger text'); // 17px to 22px: a 43px row becomes 50px ([UI-118])
    await expect.poll(height).toBeGreaterThan(before * 1.1); // estimated at the old size, it would grow by a screenful's rows only
  });

  test('[UI-24] a window narrowed into the phone’s arrangement makes the whole list taller, the rows not yet drawn included (R-261)', async ({
    page,
  }) => {
    const height = await anytimeAt2000(page);
    const before = await height();
    await page.setViewportSize({ width: 500, height: 800 }); // under --phone-max-width: rows 43px become 52px
    await expect.poll(height).toBeGreaterThan(before * 1.15); // estimated at the desktop's row, it would grow by a screenful's rows only
  });

  test('[UI-55] [CMD-31] ADR 239: a task chosen in Quick find, near the end of the list, is placed a quarter of the way down it', async ({
    page,
  }) => {
    await anytimeAt2000(page);
    let title = '';
    await expect.poll(async () => (title = await taskTitleAt(page, 'Anytime', 0.9))).not.toBe('');
    await quickFind(page, title);
    await expect(page.getByRole('treeitem', { selected: true })).toContainText(title);
    await expect.poll(() => selectedAt(page)).toBeCloseTo(0.25, 1);
  });

  test('[UI-55] R-331: on the phone a task chosen in Quick find, near the end of the list, is scrolled into view', async ({
    page,
  }) => {
    await anytimeAt2000(page);
    await page.setViewportSize({ width: 393, height: 659 });
    await expect(page.locator('html')).toHaveAttribute('data-arrangement', 'phone');
    let title = '';
    await expect.poll(async () => (title = await taskTitleAt(page, 'Anytime', 0.9))).not.toBe(''); // past many screens of rows, once their titles are read
    await quickFind(page, title); // [CMD-51] on the phone its screen opens over the list
    await page.getByRole('complementary', { name: 'Task details' }).getByRole('button', { name: 'Back' }).click();
    const chosen = page.getByRole('treeitem', { selected: true });
    await expect(chosen).toContainText(title);
    await expect(chosen).toBeInViewport({ ratio: 0.9 });
    await expect.poll(() => selectedAt(page)).toBeCloseTo(0.25, 1); // ADR 239: placed as a jump once shown again
  });
});
