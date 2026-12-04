import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { palette } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { editViewByMenu, screenTitle, viewEditor, viewsBack } from './support/landmarks';
import { openView } from './support/screens';
import { TEXT_SIZES } from '../../packages/core/src/commands/text-size';

/**
 * [UI-04] ADR 249: the list's width in px from which the actions sit on the title's line, at the text size now: the token
 * `--header-beside-w`, in `em` of the header's wrapper, times that wrapper's font size, both read from the page.
 */
async function besideWidth(page: Page): Promise<number> {
  return page.evaluate(() => {
    const token = getComputedStyle(document.documentElement).getPropertyValue('--header-beside-w').trim();
    if (!token.endsWith('em')) throw new Error(`--header-beside-w is “${token}”, not in em`);
    const wrapper = document.querySelector('.screen-header')!;
    return parseFloat(token) * parseFloat(getComputedStyle(wrapper).fontSize);
  });
}

/** Sizes the window so the list's column is `width` wide, measured, not summed: the sidebar and a pane are what they are. */
async function listWidth(page: Page, width: number) {
  const main = page.locator('main.main');
  for (let i = 0; i < 3; i++) {
    const now = await main.evaluate((el) => el.getBoundingClientRect().width);
    if (Math.abs(now - width) < 0.5) return;
    const vp = page.viewportSize()!;
    await page.setViewportSize({ width: Math.round(vp.width + width - now), height: vp.height });
  }
  await expect.poll(() => main.evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(width);
}

/** Where the list starts and how the header is laid out: the first row's top, the header's height, the actions beside the title or under it. */
async function layout(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector('header.header')!;
    const titles = header.querySelector('.titles')!.getBoundingClientRect();
    // `.actions` is `display: contents` on the title's line: its last child, "⋯" or *Done*, stands for where it is
    const actions = header.querySelector('.actions > :last-child')!.getBoundingClientRect();
    const subtitle = header.querySelector('.subtitle')!;
    return {
      firstRow: Math.round(document.querySelector('[role=tree] .row')!.getBoundingClientRect().top),
      height: Math.round(header.getBoundingClientRect().height),
      beside: actions.top < titles.bottom - 1,
      subtitleWhole: subtitle.scrollWidth <= subtitle.clientWidth + 1,
    };
  });
}

async function textSize(page: Page, end: 'Home' | 'End') {
  await palette(page, 'Text size');
  await page.keyboard.press(end);
  await page.keyboard.press('Enter');
}

/** The header's title block and its pill/options never overlap, and nothing leaves the header. */
async function expectTidyHeader(page: Page, name: string) {
  const header = page.locator('header.header');
  // the actions from the pill's start to the last button's end: on the title's line `.actions` draws no box of its own
  const [titles, subtitle, first, last, box] = await Promise.all([
    header.locator('.titles').boundingBox(),
    header.locator('.subtitle').boundingBox(),
    header.locator('.actions > :first-child').boundingBox(),
    header.locator('.actions > :last-child').boundingBox(),
    header.boundingBox(),
  ]);
  if (!titles || !subtitle || !first || !last || !box) throw new Error('header parts missing');
  const top = Math.min(first.y, last.y);
  const actions = {
    x: first.x,
    y: top,
    width: last.x + last.width - first.x,
    height: Math.max(first.y + first.height, last.y + last.height) - top,
  };
  const fontSize = await header.locator('.subtitle').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(subtitle.height, `${name}: the subtitle stays on one line`).toBeLessThan(fontSize * 2); // two lines are at least twice its size, at any text size ([UI-94])
  const overlap =
    titles.x < actions.x + actions.width &&
    actions.x < titles.x + titles.width &&
    titles.y < actions.y + actions.height &&
    actions.y < titles.y + titles.height;
  expect(overlap, `${name}: the filter pill doesn't overlap the title`).toBe(false);
  expect(actions.x + actions.width, `${name}: nothing sticks out of the header`).toBeLessThanOrEqual(
    box.x + box.width + 0.5,
  );
}

test.describe('view header', () => {
  test('[UI-04] in a narrow window the filter pill is under the title, never overlapping it', async ({ app: page }) => {
    await page.setViewportSize({ width: 1100, height: 720 });
    await row(page, 'Call electrician about the inverter').dblclick(); // the detail pane narrows the list to 444px, the sidebar kept ([UI-05])
    await expect(taskPane(page)).toBeVisible();
    await expectTidyHeader(page, 'Today with the pane open');

    await page.setViewportSize({ width: 720, height: 720 });
    for (const [key, name] of [
      ['1', 'Inbox'],
      ['2', 'Today'],
      ['3', 'Upcoming'],
      ['4', 'Anytime'],
      ['7', 'All tasks'],
    ] as const) {
      await page.keyboard.press(`${mod}+${key}`);
      await expect(screenTitle(page)).toHaveText(name);
      await expectTidyHeader(page, name);
    }
  });

  // ADR 249: each case inside the old fault's band, where "· 2 selected" used to move the actions between the lines:
  // Today needed 918px with it and fitted without it; All tasks, on its own line beside a narrow column's actions.
  // Today's just past the width the actions move from (`besideWidth`, read at the test's turn), All tasks' under it.
  for (const [view, past, pane] of [
    ['Today', 20, false],
    ['Today', 20, true],
    ['All tasks', null, false],
    ['All tasks', null, true],
  ] as const)
    test(`[UI-04] [UI-49] the list doesn't move as the selection changes: ${view}, a list ${past === null ? '780px' : `${past}px past the actions' width`} wide, the pane ${pane ? 'open' : 'closed'}`, async ({
      app: page,
    }) => {
      await page.setViewportSize({ width: 1800, height: 800 });
      await openView(page, view);
      const rows = page.locator('[role=tree] .row');
      if (pane) {
        await rows.nth(0).dblclick();
        await expect(taskPane(page)).toBeVisible();
      } else await rows.nth(0).click();
      const beside = await besideWidth(page);
      const width = past === null ? 780 : Math.round(beside + past);
      await listWidth(page, width);
      const one = await layout(page);
      expect(one.beside, 'the actions on the title’s line from `--header-beside-w`').toBe(width >= beside);
      expect(one.subtitleWhole, 'the subtitle whole: the pill gives way first').toBe(true);
      await rows.nth(1).click({ modifiers: ['Shift'] });
      await expect(page.getByRole('button', { name: '2 selected' })).toBeVisible();
      expect(await layout(page), 'two selected').toEqual(one);
      await rows.nth(0).click();
      await expect(page.getByRole('button', { name: '2 selected' })).toHaveCount(0);
      expect(await layout(page), 'one selected again').toEqual(one);
    });

  test('[UI-04] [UI-59] the quick filter doesn’t change the header', async ({ app: page }) => {
    await page.setViewportSize({ width: 1800, height: 800 });
    await listWidth(page, Math.round((await besideWidth(page)) + 20));
    const { height } = await layout(page);
    await page.keyboard.press('F');
    await expect(page.getByRole('textbox', { name: /quick filter/i })).toBeFocused();
    expect((await layout(page)).height).toBe(height);
    await page.keyboard.press('Escape');
    expect((await layout(page)).height).toBe(height);
  });

  test('[UI-04] [UI-94] the width grows with the text: at the largest text size a list 1200px wide holds the actions under the title', async ({
    app: page,
  }) => {
    await page.setViewportSize({ width: 1800, height: 800 });
    await listWidth(page, 1200);
    expect((await layout(page)).beside).toBe(true);
    await textSize(page, 'End');
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', `${TEXT_SIZES.max}px`);
    expect(await besideWidth(page), 'the width grew with the text').toBeGreaterThan(1200);
    expect((await layout(page)).beside, '1200px is under the actions’ width at the largest text').toBe(false);
    await listWidth(page, Math.round((await besideWidth(page)) + 20));
    expect((await layout(page)).beside).toBe(true);
  });

  test('[UI-04] in a wide list the pill shows its whole filter: no cap of its own (ADR 249’s amendment)', async ({
    app: page,
  }) => {
    await page.setViewportSize({ width: 1800, height: 800 });
    await openView(page, 'Today'); // its filter is long
    await listWidth(page, 1400);
    const text = page.locator('header.header .actions > :first-child span').first();
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'the filter whole').toBe(true);
  });

  test('[UI-04] a long name and a long filter just above 52em: the pill gives way, the buttons stay whole', async ({
    app: page,
  }) => {
    await page.setViewportSize({ width: 1800, height: 800 });
    await openView(page, 'Today'); // its filter is long: its pill at its widest
    await editViewByMenu(page);
    const editor = viewEditor(page);
    await editor
      .getByRole('textbox', { name: 'View name' })
      .fill('Everything due before the quarter closes, at home and at work');
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toHaveCount(0);
    await listWidth(page, Math.ceil((await besideWidth(page)) + 1));
    expect((await layout(page)).beside).toBe(true);
    await expectTidyHeader(page, 'a long name');
    const header = page.locator('header.header');
    const box = (await header.boundingBox())!;
    const pill = (await header.locator('.actions > :first-child').boundingBox())!;
    expect(pill.width, 'the pill gave way before the title').toBeLessThan(100);
    for (const name of ['Quick filter', 'View actions']) {
      const b = (await header.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(b.x + b.width, `${name} inside the header`).toBeLessThanOrEqual(box.x + box.width + 0.5);
    }
    await expect(screenTitle(page)).toHaveAttribute('title', /^Everything due before/);
  });
});

// [UI-32] An iPad: the desktop's arrangement under a finger, where "N selected" could have grown its line to a finger's height.
test.describe('view header under a finger', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test('[UI-04] [UI-49] [UI-85] two selected with ⇧↓, and the selection mode’s Done, leave the list where it was', async ({
    app: page,
  }) => {
    await page.locator('[role=tree]').focus();
    await page.keyboard.press('ArrowDown');
    const one = await layout(page);
    await page.keyboard.press('Shift+ArrowDown');
    await expect(page.getByRole('button', { name: '2 selected' })).toBeVisible();
    expect(await layout(page)).toEqual(one);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'View actions' }).click();
    await page
      .getByRole('menu', { name: 'View actions' })
      .getByRole('menuitem', { name: /^Select$/ })
      .click();
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
    expect((await layout(page)).height).toBe(one.height);
  });
});

// [UI-24] ADR 249: the phone's date and count on two lines always, so a count's width never moves the list.
for (const end of ['Home', 'End'] as const)
  test(`@phone [UI-24] the list starts at one height whatever the count's width, at the ${end === 'Home' ? 'smallest' : 'largest'} text size`, async ({
    app: page,
  }) => {
    if (end === 'End') await textSize(page, end);
    const top = async () => (await page.locator('[role=tree] .row').first().boundingBox())!.y;
    const tops: number[] = [];
    for (const view of ['Inbox', 'All tasks']) {
      await viewsBack(page).tap();
      await openView(page, view, 'tap');
      await expect(screenTitle(page)).toHaveText(view);
      await expect(page.locator('.phone-line .line')).toHaveCount(2);
      tops.push(await top());
    }
    expect(tops[1], '"23 tasks · 1 in Someday" against "2 tasks"').toBe(tops[0]);
  });

// ADR 249's amendment: what the quick filter says about the text has a line of its own, and its words one line, so
// typing a filter, words or a half-typed filter never moves the list.
for (const phone of [false, true])
  test(`${phone ? '@phone ' : ''}[UI-59] [UI-86] typing in the quick filter never moves the list`, async ({
    app: page,
  }) => {
    if (!phone) await openView(page, 'All tasks');
    else {
      await viewsBack(page).tap();
      await openView(page, 'All tasks', 'tap');
    }
    await expect(screenTitle(page)).toHaveText('All tasks');
    await palette(page, 'Quick filter');
    const field = page.getByRole('search', { name: 'Quick filter' }).getByRole('textbox', { name: 'Quick filter' });
    // where the list's scroller starts: the rows inside it change with the filter
    const top = () =>
      page.getByRole('tree').evaluate((tree) => Math.round(tree.parentElement!.getBoundingClientRect().top));
    await field.fill('');
    const empty = await top();
    for (const [text, says] of [
      ['invoice', /^Titles containing/],
      ['invoice & colour = red', /^Not a filter yet: /],
      ['#admin', /^\s*$/],
    ] as const) {
      await field.fill(text);
      await expect(page.getByRole('search', { name: 'Quick filter' }).locator('.note')).toHaveText(says);
      expect(await top(), text).toBe(empty);
    }
    // [UI-32] Syntax, offered after the reason, keeps its press area off the bar's own controls above it
    await field.fill('invoice & colour = red');
    const syntax = page.getByRole('search', { name: 'Quick filter' }).getByRole('button', { name: 'Syntax' });
    await expect(syntax).toBeVisible();
    const hits = await syntax.evaluate((el) => {
      const own = el.getBoundingClientRect();
      const before = getComputedStyle(el, '::before');
      const area = {
        t: own.top - Math.max(0, -parseFloat(before.top) || 0),
        b: own.bottom + Math.max(0, -parseFloat(before.bottom) || 0),
        l: own.left,
        r: own.right,
      };
      return [...el.closest('[role=search]')!.querySelectorAll('button, input')]
        .filter((other) => other !== el)
        .filter((other) => {
          const o = other.getBoundingClientRect();
          return o.left < area.r && area.l < o.right && o.top < area.b && area.t < o.bottom;
        })
        .map((other) => other.getAttribute('aria-label') ?? other.textContent?.trim());
    });
    expect(hits, 'controls under Syntax’s press area').toEqual([]);
  });
