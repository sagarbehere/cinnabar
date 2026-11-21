import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { row, taskPane as pane } from './support/rows';
import { framesPass, pastDoubleClick } from './support/timing';
import { queueIdle } from './support/queue';

/** A computed style of the row's selection highlight (its ::before layer). */
const before = (l: Locator, prop: string) =>
  l.evaluate((el, p) => getComputedStyle(el, '::before').getPropertyValue(p), prop);
const selectedText = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? '');

/**
 * B-89: the window made shorter until the list's bottom edge halves the last row wholly in view; that row's title,
 * a point on its visible half, and the list's scroll then and now.
 */
async function cutRow(page: Page) {
  const scroller = page.locator('.scroller');
  const shown = () =>
    scroller.evaluate((el) => {
      const bottom = el.getBoundingClientRect().bottom;
      const rows = [...el.querySelectorAll('[role=treeitem]')].map((r) => ({
        title: r.querySelector('.title')?.textContent?.trim() ?? '',
        box: r.getBoundingClientRect(),
      }));
      const last = rows.filter((r) => r.box.bottom <= bottom).at(-1)!;
      return {
        title: last.title,
        rise: bottom - (last.box.top + last.box.height / 2),
        bottom,
        scrollTop: el.scrollTop,
      };
    });
  const whole = await shown();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: Math.round(size.height - whole.rise) }); // the list's edge now halves that row
  const cut = await shown();
  expect(cut.title, 'the row is cut by the edge now').not.toBe(whole.title);
  const box = (await scroller.boundingBox())!;
  return {
    title: whole.title,
    x: box.x + 120,
    y: cut.bottom - 4,
    was: cut.scrollTop,
    scrollTop: async () => (await shown()).scrollTop,
  };
}

test.describe('how a selection looks and behaves with the mouse', () => {
  test('[UI-54] a shift-click range reads as one group of separate tasks, and no text gets selected', async ({
    app: page,
  }) => {
    await row(page, 'Evolu spike').click();
    await row(page, 'Relay on sync host with Access bypass').click({ modifiers: ['Shift'] });
    expect(await selectedText(page)).toBe('');
    // Each selected row has its own highlight (a layer behind it): 2px apart from the next selected
    // row, slightly rounded where they meet, fully rounded at the ends of the run.
    const first = row(page, 'Evolu spike');
    const middle = row(page, 'iOS persistence test');
    const last = row(page, 'Relay on sync host with Access bypass');
    await expect(last).toHaveAttribute('aria-selected', 'true');
    const join = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--radius-join').trim(),
    );
    const end = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--radius-row').trim(),
    );
    await expect
      .poll(async () => [
        await before(first, 'border-top-left-radius'),
        await before(first, 'border-bottom-left-radius'),
        await before(first, 'bottom'),
      ])
      .toEqual([end, join, '2px']);
    await expect
      .poll(async () => [
        await before(middle, 'border-top-left-radius'),
        await before(middle, 'border-bottom-left-radius'),
        await before(middle, 'bottom'),
      ])
      .toEqual([join, join, '2px']);
    await expect
      .poll(async () => [
        await before(last, 'border-top-left-radius'),
        await before(last, 'border-bottom-left-radius'),
        await before(last, 'bottom'),
      ])
      .toEqual([join, end, '0px']);

    // Dragging across titles doesn't select text either. (Last: the drag also moves the selected
    // tasks, which would change the rows checked above.)
    const a = await row(page, 'Force-quit and reopen').locator('.title').boundingBox();
    const b = await row(page, 'Headless Node client on VPS').locator('.title').boundingBox();
    await page.mouse.move(a!.x + 5, a!.y + 5);
    await page.mouse.down();
    await page.mouse.move(b!.x + 40, b!.y + 5, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    expect(await selectedText(page)).toBe('');
  });

  test('[UI-31] the keyboard cursor outline hides after a click and shows again after a key', async ({ app: page }) => {
    const task = row(page, 'Send invoice');
    await task.click();
    await expect(task).not.toHaveClass(/\bactive\b/);
    await page.keyboard.press('ArrowUp');
    await expect(row(page, 'Pay property tax')).toHaveClass(/\bactive\b/);
  });

  test('[UI-55] a double-click inside a selection opens the pane for all of them; a single click then selects one', async ({
    app: page,
  }) => {
    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await row(page, 'Pay property tax').dblclick();
    await expect(pane(page)).toContainText('2 tasks selected');
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Escape'); // closes the pane
    await row(page, 'Send invoice').click();
    await expect(row(page, 'Pay property tax')).toHaveAttribute('aria-selected', 'false');
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
  });

  test("[UI-55] a double-click on a row the list's bottom edge cuts opens that task; the click scrolls nothing (B-89)", async ({
    app: page,
  }) => {
    const cut = await cutRow(page);
    await page.mouse.dblclick(cut.x, cut.y);
    await expect(pane(page).getByRole('textbox', { name: 'Title' })).toHaveValue(cut.title);
    expect(await cut.scrollTop()).toBe(cut.was);
  });

  test("[UI-55] [UI-50] a right-click on a row the list's bottom edge cuts opens its menu where pressed, scrolling nothing (review F1 of 25c61d1)", async ({
    app: page,
  }) => {
    const cut = await cutRow(page);
    await page.mouse.click(cut.x, cut.y, { button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    await queueIdle(page); // the right-click's selection has run
    await framesPass(page, 2); // and the frames the list aims a scroll in
    expect(await cut.scrollTop()).toBe(cut.was); // while the menu is open: closing it gives the focus back, which scrolls
    await page.keyboard.press('Escape'); // the open menu hides the list from roles
    await expect(row(page, cut.title)).toHaveAttribute('aria-selected', 'true');
  });
});

test('[UI-55] a click inside a selection, then a quick ⇧-click, selects the range from the clicked task', async ({
  app: page,
}) => {
  await row(page, 'Evolu spike').click();
  await row(page, 'Headless Node client on VPS').click({ modifiers: ['Shift'] });
  // Inside the selection: this click waits for a possible double-click…
  await row(page, 'Force-quit and reopen').click();
  // …and a ⇧-click before the wait is over counts from it.
  await row(page, 'Relay on sync host with Access bypass').click({ modifiers: ['Shift'] });
  await page.waitForTimeout(pastDoubleClick());
  const selected = await page.locator('[role=treeitem][aria-selected=true] .title').allTextContents();
  expect(selected).toEqual([
    'Force-quit and reopen',
    'Simulate storage pressure',
    'Relay on sync host with Access bypass',
  ]);
});
