import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { palette } from './support/entry';
import { screenTitle as title, sidebar, toast, viewEditor } from './support/landmarks';
import { smallTargets } from './support/phone';
import { queueIdle } from './support/queue';
import { row, taskPane, pointerAway } from './support/rows';
import { framesPass, pastCompleteLinger } from './support/timing';
import { openView } from './support/screens';
import { TEXT_SIZES } from '../../packages/core/src/commands/text-size';

// [UI-24] D79: a view's screen on the phone: "⋯" holds the header's quick filter and view options, Undo and Redo, and the
// view's commands (the items are the store's, `menus.test.ts`: this proves the wiring); each row's chevron and checkbox
// are a finger's press side by side (B-70), and a row's tag is the row's to tap ([UI-66]).

const more = (page: Page) => page.getByRole('button', { name: 'View actions' });
const menu = (page: Page) => page.getByRole('menu', { name: 'View actions' });

/** Taps `dx` pixels right of a control's box (left of it, when negative), level with its centre: in its press area, off its drawing. */
async function tapBeside(page: Page, control: Locator, dx: number) {
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  if (!box) throw new Error('the control isn’t drawn');
  await page.touchscreen.tap(dx < 0 ? box.x + dx : box.x + box.width + dx, box.y + box.height / 2);
}

test('@phone [UI-24] [UI-87] "⋯" has the view’s menu in place of the header’s buttons; Back closes it, and its items act on the view', async ({
  app: page,
}) => {
  await expect(title(page)).toHaveText('Today');
  await expect(more(page)).toHaveCount(1); // one view menu, at the top right
  await expect(page.getByRole('button', { name: /^Quick filter/ })).toHaveCount(0);
  await more(page).tap();
  await expect(menu(page).getByRole('menuitem')).toHaveText([
    /Edit view…/,
    /Group by…/,
    /Change icon…/,
    /Quick filter/,
    /^Select$/,
    /^Collapse all/,
    /^Expand all/,
    /Reset view to default/,
    /Unpin from sidebar/,
    /Delete view/,
  ]); // nothing to undo yet
  await page.goBack(); // Back closes the menu first
  await expect(menu(page)).toBeHidden();
  await expect(title(page)).toHaveText('Today');
  await more(page).tap();
  await menu(page)
    .getByRole('menuitem', { name: /Edit view…/ })
    .tap();
  await expect(viewEditor(page)).toBeVisible(); // over the list
  await page.goBack();
  await expect(viewEditor(page)).toBeHidden();
  await more(page).tap();
  await menu(page)
    .getByRole('menuitem', { name: /Quick filter/ })
    .tap();
  await expect(page.getByRole('textbox', { name: 'Quick filter' })).toBeVisible();
});

test('@phone [UI-24] [UI-32] [UI-07] [CMD-15] a tap beside a row’s checkbox completes it, beside its chevron collapses it; then "⋯" has Undo', async ({
  app: page,
}) => {
  const parent = row(page, 'Evolu spike');
  await tapBeside(page, parent.getByRole('button', { name: 'Collapse' }), -14);
  await expect(parent).toHaveAttribute('aria-expanded', 'false');
  await tapBeside(page, parent.getByRole('button', { name: 'Expand' }), -14);
  await expect(parent).toHaveAttribute('aria-expanded', 'true');
  const task = row(page, 'Call electrician');
  await tapBeside(page, task.getByRole('checkbox'), 12); // between the checkbox and the title
  await expect(toast(page)).toContainText('Completed “Call electrician about the…”'); // [CMD-33] at once
  await pointerAway(page); // ADR 241: a held row leaves once the pointer does
  await expect(task).toHaveCount(0, { timeout: pastCompleteLinger() }); // after a moment, ADR 192
  await more(page).tap();
  await expect(menu(page).getByRole('menuitem', { name: /Redo/ })).toHaveCount(0);
  await menu(page).getByRole('menuitem', { name: /Undo/ }).tap();
  await expect(task.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
  await more(page).tap();
  await expect(menu(page).getByRole('menuitem', { name: /Redo/ })).toBeVisible();
});

test('@phone [UI-24] [UI-66] [UI-84] a tap on a row’s tag is the row’s: it opens the task’s screen, and the view stays', async ({
  app: page,
}) => {
  await row(page, 'Call electrician').getByText('#calls').tap();
  await expect(taskPane(page).getByRole('textbox', { name: 'Title' })).toHaveValue(/Call electrician/);
  await page.goBack();
  await expect(title(page)).toHaveText('Today');
  await expect(page.getByRole('textbox', { name: 'Quick filter' })).toBeHidden();
});

/**
 * [UI-24] D79: each row's press areas across, from the layout: the chevron's (its `::before` joined with its box), the
 * checkbox's, and where the title starts; a row's chevron's area must end where its checkbox's may start, and the
 * checkbox's before the title (review F2 of 2e42b08).
 */
const overlaps = (page: Page) =>
  page.evaluate(() => {
    const across = (el: Element) => {
      const box = el.getBoundingClientRect();
      const [before, own] = [getComputedStyle(el, '::before'), getComputedStyle(el)];
      // placed from the padding box, inside the border; negative insets reach out
      return {
        l: box.left + parseFloat(own.borderLeftWidth) + parseFloat(before.left),
        r: box.right - parseFloat(own.borderRightWidth) - parseFloat(before.right),
      };
    };
    return [...document.querySelectorAll('[role=treeitem]')].flatMap((row) => {
      const chevron = row.querySelector('.chevron');
      const check = row.querySelector('.checkbox');
      const title = row.querySelector('.title');
      if (!check || !title) return [];
      const box = across(check);
      const wrong = [box.r > title.getBoundingClientRect().left + 0.5 ? 'the checkbox’s area over the title' : null];
      if (chevron) wrong.push(across(chevron).r > box.l + 0.5 ? 'the chevron’s area over the checkbox’s' : null);
      return wrong.filter((w) => w !== null).map((w) => `${title.textContent?.trim()}: ${w}`);
    });
  });

// [UI-32] [UI-94] B-70: the bar's controls and every row's a finger's size, at the smallest text size and the largest.
for (const size of [TEXT_SIZES.min, TEXT_SIZES.max])
  test(`@phone [UI-24] [UI-32] [UI-94] a view’s screen’s controls are a finger’s size at ${size}px`, async ({
    app: page,
  }) => {
    await palette(page, 'Text size');
    await page.keyboard.press(size === TEXT_SIZES.min ? 'Home' : 'End');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', `${size}px`);
    expect(await smallTargets(page, { within: '.view-header, [role=tree]', scroll: true })).toEqual({
      small: [],
      unjudged: [],
    });
    expect(await overlaps(page)).toEqual([]);
  });

test('@phone [UI-27] a deadline within the next 6 days shows as its weekday alone', async ({ app: page }) => {
  await expect(title(page)).toHaveText('Today');
  const chips = row(page, 'Renew car insurance').locator('.chips');
  await expect(chips).toContainText('Tue'); // 29 Sep, two days on
  await expect(chips).not.toContainText('29 Sep');
});

// [UI-87] B-108: iOS's swipe from the right edge is the browser's forward; on the views screen it brings back the view left.
test('@phone [UI-87] forward on the views screen brings back the view Back left, and it stays', async ({
  app: page,
}) => {
  await expect(title(page)).toHaveText('Today');
  await page.goBack(); // the views screen
  await expect(page.getByRole('button', { name: /^Upcoming/ })).toBeVisible();
  await page.goForward();
  await expect(title(page)).toHaveText('Today');
  await queueIdle(page); // the forward's job has run, and the history followed
  await expect(title(page)).toHaveText('Today');
  await expect(row(page, 'Send invoice')).toBeVisible();
});

// [UI-76] [UI-24] B-110: on the phone the sidebar's footer is under the list, so a view's bar shows the sync status too.
test('@phone [UI-76] [UI-24] a view’s bar shows the sync status beside “⋯”, a finger’s size; a tap opens Settings → Sync', async ({
  app: page,
}) => {
  const status = page
    .locator('.phone-head')
    .getByRole('button', { name: 'Sync is off: this device keeps its data to itself.' });
  await expect(status).toBeVisible();
  expect(await smallTargets(page, { within: '.phone-head' })).toEqual({ small: [], unjudged: [] });
  await status.tap();
  await expect(title(page)).toHaveText('Sync');
  await expect(page.getByText('Sync is off', { exact: true })).toBeVisible();
});

test('@phone [UI-87] B-116: a view’s list shown again, by forward, by its link or by Back from a task’s screen, is where it was scrolled', async ({
  app: page,
}) => {
  const scroller = page.locator('.scroller').filter({ has: page.getByRole('tree') });
  /** The scroll, and the first row in view with how far its top is above the list's. */
  const place = () =>
    scroller.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      const first = [...el.querySelectorAll<HTMLElement>('[role=treeitem]')].find(
        (r) => r.getBoundingClientRect().bottom > top + 1,
      );
      return {
        scrolled: Math.round(el.scrollTop),
        first: first?.id,
        at: Math.round((first?.getBoundingClientRect().top ?? 0) - top),
      };
    });
  /** A row wholly in view: a tap on it scrolls nothing. */
  const inView = () =>
    scroller.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      return [...el.querySelectorAll<HTMLElement>('[role=treeitem]')].find((r) => r.getBoundingClientRect().top >= top)!
        .id;
    });
  await scroller.evaluate((el) => (el.scrollTop = 200)); // mid-list, rows of wrapped titles and chips above
  await expect.poll(async () => (await place()).scrolled).toBe(200);
  const left = await place();
  await page.goBack(); // the views screen
  await expect(sidebar(page)).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('tree')).toBeVisible();
  await framesPass(page);
  expect(await place()).toEqual(left);
  await page.goBack();
  await openView(page, 'Today', 'tap'); // the view open, by its link
  await expect(page.getByRole('tree')).toBeVisible();
  await framesPass(page);
  expect(await place()).toEqual(left);
  await page
    .locator(`#${await inView()}`)
    .locator('.title')
    .tap(); // its task's screen
  await expect(taskPane(page)).toBeVisible();
  await page.goBack();
  await expect(taskPane(page)).toBeHidden();
  await framesPass(page);
  expect(await place()).toEqual(left);
});

// [UI-56] ADR 237 decision 9: in the phone's narrow list, a parent's open-subtasks count stays at the end of its title's
// line; the other chips wrap under the title. A parent whose only chip is its count is one line.
test('@phone [UI-56] [UI-08] a parent’s count stays on its title’s line; its other chips wrap under the title', async ({
  app: page,
}) => {
  const top = async (l: Locator) => (await l.boundingBox())!.y;
  const middle = async (l: Locator) => ((b) => b.y + b.height / 2)((await l.boundingBox())!);
  const onlyCount = row(page, 'Todo app');
  await expect(onlyCount.locator('.count')).toHaveText(/^7/); // its number, then its label for a screen reader
  expect(Math.round((await onlyCount.boundingBox())!.height)).toBe(52); // one line: the phone's row at the default size
  const withChips = row(page, 'Evolu spike');
  const count = withChips.locator('.count');
  const title = withChips.locator('.title');
  expect(Math.abs((await middle(count)) - (await middle(title)))).toBeLessThan(4); // level with the title's one line
  expect(await top(withChips.getByText('P1'))).toBeGreaterThan((await top(title)) + 12); // the priority on the next line
});
