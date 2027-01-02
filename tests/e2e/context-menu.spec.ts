import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { enterTasks, pickerOpen } from './support/entry';
import { queueIdle } from './support/queue';
import { row } from './support/rows';
import { shownKeys } from './support/shown-keys';
import { holdWhereNothingOpens, longPress, pressAndMove, pressThat } from './support/touch';
import { DRAG_START_PX } from '../../packages/ui/src/logic/timing';
import { screenTitle, screenTitleUnderMenu, sidebar, toast, tokenColour } from './support/landmarks';
import { openView } from './support/screens';

// The menu shows each key the way this platform writes it (⇧N and ⌫ on macOS, Shift+N and Backspace elsewhere).
const key = (keys: string) => shownKeys(keys).replace(/\+/g, '\\+');
const menu = (page: Page) => page.getByRole('menu', { name: 'Task actions' });

test.describe('right-click menu', () => {
  test('[UI-50] [CMD-18] right-clicking a row selects it and offers New subtask, Move to…, Repeat…, Copy link, Pin as view and Delete task, with their keys; Mark processed only for a task in the Inbox (ADR 195)', async ({
    app: page,
  }) => {
    const task = row(page, 'Send invoice');
    await task.click({ button: 'right' });
    // (While the menu is open, the list is hidden from assistive tech, so check the row's class.)
    await expect(page.locator('.row.selected', { hasText: 'Send invoice' })).toBeVisible();
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      new RegExp(`New subtask\\s*${key('Shift+N')}`),
      /Move to…\s*M/, // no Mark processed: Send invoice is out of the Inbox (ADR 195; flags.spec has it for one in the Inbox)
      /Repeat…\s*R/, // [CMD-58] no Skip this one nor Remove repeat: it doesn't repeat (repeat.spec has them)
      new RegExp(`Copy link\\s*${key('Alt+C')}`), // [CMD-64]
      /^Pin as view$/,
      new RegExp(`Delete task\\s*${key('Backspace')}`),
    ]);
    await menu(page)
      .getByRole('menuitem', { name: /New subtask/ })
      .click();
    await enterTasks(page, ['Attach receipt']); // [CMD-27] the entry row opens under it
    await expect(row(page, 'Attach receipt')).toHaveAttribute('aria-level', '3');
  });

  test('[UI-50] "Pin as view" in the menu pins the task in the chosen sidebar group', async ({ app: page }) => {
    await row(page, 'Send invoice').click({ button: 'right' });
    await menu(page).getByRole('menuitem', { name: 'Pin as view' }).click();
    await pickerOpen(page, 'Pin as view');
    await page.keyboard.type('Pinned');
    await page.keyboard.press('Enter');
    await expect(screenTitle(page)).toHaveText('Send invoice');
    await expect(sidebar(page).getByText('Pinned')).toBeVisible();
  });

  test('[UI-50] inside a selection of several tasks the menu offers Move to… and Delete for all of them (Mark processed only with one in the Inbox, ADR 195)', async ({
    app: page,
  }) => {
    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await row(page, 'Send invoice').click({ button: 'right' });
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      /Move to…\s*M/,
      /Repeat…\s*R/,
      new RegExp(`Delete 2 tasks\\s*${key('Backspace')}`),
    ]);
    await menu(page)
      .getByRole('menuitem', { name: /Move to/ })
      .click();
    await pickerOpen(page, 'Move to…');
    await page.keyboard.type('Someday');
    await expect(page.getByRole('option', { name: 'Someday', exact: true })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Pay property tax')).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toHaveCount(0);
  });

  test('[UI-50] Delete in the menu deletes every selected task', async ({ app: page }) => {
    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await row(page, 'Send invoice').click({ button: 'right' });
    await menu(page)
      .getByRole('menuitem', { name: /Delete 2 tasks/ })
      .click();
    await expect(toast(page)).toContainText('Deleted 2 tasks');
    await expect(row(page, 'Pay property tax')).toHaveCount(0);
  });

  test('[UI-50] what deletes is in red, the rest isn’t (ADR 104)', async ({ app: page }) => {
    await row(page, 'Send invoice').click({ button: 'right' });
    const colour = (name: RegExp) =>
      menu(page)
        .getByRole('menuitem', { name })
        .evaluate((el) => getComputedStyle(el).color);
    const red = await tokenColour(page, 'red');
    expect(await colour(/Delete task/)).toBe(red);
    expect(await colour(/Move to/)).not.toBe(red);
  });

  test('[UI-50] a long-press on a touch screen acts on the row pressed, with nothing selected or another row selected (R-206)', async ({
    app: page,
  }) => {
    await longPress(row(page, 'Send invoice'), menu(page)); // the list opens with nothing selected
    await expect(page.locator('.row.selected', { hasText: 'Send invoice' })).toBeVisible();
    await page.keyboard.press('Escape');
    await longPress(row(page, 'Call electrician'), menu(page)); // another row selected
    await expect(page.locator('.row.selected')).toHaveText([/Call electrician/]);
    await menu(page)
      .getByRole('menuitem', { name: /Delete task/ })
      .click();
    await expect(row(page, 'Call electrician')).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible();
  });

  test('[UI-50] [UI-18] where the main pointer is a mouse, after a long-press opens the menu the same finger moving drags nothing (a new press: click-intent.test.ts)', async ({
    app: page,
  }) => {
    const lift = await pressAndMove(row(page, 'Send invoice'), DRAG_START_PX * 4, menu(page));
    await expect(page.locator('body.dragging')).toHaveCount(0); // (a drag ends at the lift: look before it)
    await lift();
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(row(page, 'Send invoice')).toBeVisible();
  });

  test('[UI-50] a press let go, one that turns into a scroll, and a long-press outside the rows open nothing (R-206)', async ({
    app: page,
  }) => {
    await pressThat(row(page, 'Send invoice'), 'lets go');
    await pressThat(row(page, 'Send invoice'), 'scrolls');
    await openView(page, 'Upcoming'); // a list grouped by day: its headings are in the list, outside the rows
    await page.getByRole('treeitem').first().click(); // a row selected: the menu has items, so only the list's refusal keeps it shut
    await holdWhereNothingOpens(page.locator('[role=tree] .heading').first());
    await expect(menu(page)).toHaveCount(0);
  });

  test('[UI-57] a long-press on a view in the sidebar opens that view and its menu, as a right-click does (R-206), selecting no text', async ({
    app: page,
  }) => {
    const views = page.getByRole('menu', { name: 'View actions' });
    const upcoming = sidebar(page).getByRole('button', { name: /^Upcoming/ });
    // OQ-27: the press selects no text, so iPadOS's own text menu never comes over this one
    expect(await upcoming.evaluate((e) => getComputedStyle(e).getPropertyValue('-webkit-user-select'))).toBe('none');
    await longPress(upcoming, views);
    await expect(screenTitleUnderMenu(page)).toHaveText('Upcoming');
    await page.keyboard.press('Escape');
    await expect(views).toHaveCount(0);
  });

  test('[UI-50] right-clicking outside the rows opens nothing, and Esc closes the menu', async ({ app: page }) => {
    await page.getByRole('button', { name: 'New task' }).last().click({ button: 'right' }); // the list's own, below its rows
    await expect(menu(page)).toHaveCount(0);
    await row(page, 'Send invoice').click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible();
  });

  test('[UI-50] B-107: a click outside the menu, on another row’s circle, only closes it', async ({ app: page }) => {
    const circle = await row(page, 'Call electrician').getByRole('checkbox').boundingBox(); // found before: an open menu hides the rest from the accessibility tree
    if (!circle) throw new Error('Call electrician isn’t on screen');
    await row(page, 'Send invoice').click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await page.mouse.click(circle.x + circle.width / 2, circle.y + circle.height / 2);
    await expect(menu(page)).toHaveCount(0);
    await queueIdle(page); // what the click would have run has run
    await expect(row(page, 'Call electrician').getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    await expect(toast(page)).not.toContainText('Completed');
  });
});
