// [UI-32] ADR 172's amendment (OQ-27): an iPad keeps the desktop's arrangement, and what a finger presses grows to a
// finger's size there too: a desktop-sized window whose main pointer is a finger.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { settings, sidebar, toast, viewEditor, editViewByMenu } from './support/landmarks';
import { pastTheSides, selectionBar, smallTargets, startSelecting } from './support/phone';
import { row, taskPane } from './support/rows';
import { liftAndLetGo } from './support/touch';
import { entryRow } from './support/entry';
import { openView } from './support/screens';

test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

/** W3: every Settings section, and in Properties every property's panel (its options' rows among them), is on the screen: nothing past its sides. */
async function settingsOnScreen(page: Page) {
  await page.keyboard.press('ControlOrMeta+Comma');
  await expect(settings(page)).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Settings sections' });
  for (const name of ['Views', 'Properties', 'Tags', 'Data', 'Sync', 'General']) {
    await tabs.getByRole('button', { name }).click();
    await expect(tabs.getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
    expect(await pastTheSides(page, '[aria-label=Settings]'), name).toEqual([]);
    if (name !== 'Properties') continue;
    const items = settings(page).locator('.settings-list .item');
    for (let i = 0; i < (await items.count()); i++) {
      await items.nth(i).click();
      expect(
        await pastTheSides(page, '[aria-label=Settings]'),
        `Properties: ${await items.nth(i).innerText()}`,
      ).toEqual([]);
    }
  }
}

test('[UI-32] an iPad: the desktop’s arrangement, with a finger’s sizes: rows and their press boxes, controls, fields’ text', async ({
  app: page,
}) => {
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-arrangement', 'desktop');
  await expect(root).toHaveAttribute('data-pointer', 'coarse');
  await expect(page.getByRole('navigation').first()).toBeVisible(); // the sidebar: the desktop's layout kept
  const height = async (l: ReturnType<typeof row>) => (await l.boundingBox())!.height;
  expect(await height(row(page, 'Send invoice'))).toBeGreaterThanOrEqual(44);
  const token = (name: string) =>
    page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  expect(await token('--press-min')).toBe(await token('--hit-min'));
  expect(await token('--control-h')).toBe(await token('--finger-h')); // [UI-118] a finger's height, growing with the text
});

test('[UI-32] B-78: on an iPad every control of the desktop’s arrangement is a finger’s size: the sidebar, the header, a task’s pane', async ({
  app: page,
}) => {
  expect(await smallTargets(page, { within: 'aside[aria-label=Views], .view-header', scroll: true })).toEqual({
    small: [],
    unjudged: [],
  });
  await row(page, 'Send invoice').click();
  await page.keyboard.press('Space'); // its pane
  await expect(taskPane(page)).toBeVisible();
  expect(await smallTargets(page, { within: '[aria-label="Task details"]', scroll: true })).toEqual({
    small: [],
    unjudged: [],
  });
});

test('[UI-66] [UI-32] B-78: on an iPad a tap on a row’s tag is the row’s, as on the phone: it selects the row, and no quick filter opens', async ({
  app: page,
}) => {
  await expect(row(page, 'Call electrician').getByRole('button', { name: '#calls' })).toHaveCount(0); // text, not a link
  await row(page, 'Call electrician').getByText('#calls').tap();
  await expect(row(page, 'Call electrician')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('textbox', { name: 'Quick filter' })).toBeHidden();
});

test.describe('upright', () => {
  test.use({ viewport: { width: 744, height: 1133 } }); // an iPad mini upright, the narrowest

  test('[UI-87] [UI-21] the owner’s iPad check: the view editor’s side column goes below its filter, and every control is on the screen and a finger’s size', async ({
    app: page,
  }) => {
    await openView(page, 'Today');
    await page.keyboard.press('/');
    const editor = viewEditor(page);
    await expect(editor).toBeVisible();
    await editor.getByRole('tab', { name: 'Builder' }).click();
    const [filter, preview] = await Promise.all([
      editor.getByRole('region', { name: 'Filter' }).boundingBox(),
      editor.getByRole('region', { name: 'Live preview' }).boundingBox(),
    ]);
    expect(preview!.y).toBeGreaterThan(filter!.y + filter!.height); // below, not beside
    expect(await pastTheSides(page, '[role=form]')).toEqual([]);
    expect(await smallTargets(page, { within: '[role=form]', scroll: true })).toEqual({ small: [], unjudged: [] });
  });

  test('[UI-05] W1, D90: upright a task’s pane hides the sidebar, so the list keeps all the pane leaves; it comes back as the pane closes', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toBeVisible();
    await expect(sidebar(page)).toBeHidden();
    expect((await page.locator('main').boundingBox())!.width).toBeGreaterThanOrEqual(320); // 744 less the pane: all there is
    await page.keyboard.press('Escape');
    await expect(taskPane(page)).toBeHidden();
    await expect(sidebar(page)).toBeVisible();
  });
  test('[UI-05] [UI-58] [PROP-19] W3, D90: upright every Settings section and property is on the screen, the sidebar giving way to it', async ({
    app: page,
  }) => {
    await settingsOnScreen(page);
    await expect(sidebar(page)).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(sidebar(page)).toBeVisible();
  });
});

test.describe('a 13" iPad Pro', () => {
  const opened = async (page: Page) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toBeVisible();
  };
  test.describe('upright', () => {
    test.use({ viewport: { width: 1032, height: 1376 } });
    test('[UI-05] W1, D90’s amendment: upright the sidebar gives way to a task’s pane on the largest iPad too, the list 444px or more', async ({
      app: page,
    }) => {
      await opened(page);
      await expect(sidebar(page)).toBeHidden();
      expect((await page.locator('main').boundingBox())!.width).toBeGreaterThanOrEqual(444);
      await page.keyboard.press('Escape');
      await expect(sidebar(page)).toBeVisible();
    });
  });
  test.describe('sideways', () => {
    test.use({ viewport: { width: 1376, height: 1032 } });
    test('[UI-05] W1, D90’s amendment: sideways the sidebar stays beside a task’s pane, the list 444px or more', async ({
      app: page,
    }) => {
      await opened(page);
      await expect(sidebar(page)).toBeVisible();
      expect((await page.locator('main').boundingBox())!.width).toBeGreaterThanOrEqual(444);
    });
  });
});

test.describe('sideways', () => {
  test.use({ viewport: { width: 1133, height: 744 } }); // an iPad mini sideways

  test('[UI-05] W1, D90: an iPad mini sideways keeps the sidebar beside a task’s pane, the list over 444px', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toBeVisible();
    await expect(sidebar(page)).toBeVisible();
    expect((await page.locator('main').boundingBox())!.width).toBeGreaterThanOrEqual(444);
  });
  test('[UI-58] [PROP-19] W3: sideways every Settings section and property is on the screen, beside the sidebar', async ({
    app: page,
  }) => {
    await settingsOnScreen(page);
    await expect(sidebar(page)).toBeVisible();
  });
  test('[UI-88] [UI-121] K1: sideways, a do date’s picker opened with the on-screen keyboard up moves above it, its calendar kept, every day in reach', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Space');
    await taskPane(page).locator('.field', { hasText: 'Do date' }).getByRole('button').click();
    const picker = page.getByRole('dialog');
    await expect(picker).toBeVisible();
    // [UI-121] the desktop's arrangement under a finger: its field focused on opening, as on the desktop (ADR 261 decision 5)
    await expect(picker.getByRole('combobox', { name: 'Do date' })).toBeFocused();
    // as iOS raises an iPad's keyboard sideways: the visual viewport shrinks, and says so (no browser here has one)
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport, 'height', { value: 744 - 400, configurable: true });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('html')).toHaveAttribute('data-keyboard', ''); // `keyboard.ts` heard it
    // [UI-121] the calendar stays: only the phone's arrangement sets it aside, and there is no icon to bring it back
    await expect(picker.locator('.dp')).toBeVisible();
    await expect(picker.getByRole('button', { name: 'Calendar' })).toHaveCount(0);
    await expect
      .poll(async () => Math.round((await picker.boundingBox())!.y + (await picker.boundingBox())!.height))
      .toBeLessThanOrEqual(744 - 400);
    // each day scrolled into view and pressed by a finger; the quick picks above them scroll under this window's storage
    // banner, which sits over every dialog (B-83)
    expect(await smallTargets(page, { within: '[role=dialog] .dp', scroll: true })).toEqual({
      small: [],
      unjudged: [],
    });
  });
  test('[UI-88] K1, B-81: sideways, a placed popover with a field (a chip’s “+ Add”) keeps above the on-screen keyboard', async ({
    app: page,
  }) => {
    await openView(page, 'Today');
    await editViewByMenu(page);
    const chips = viewEditor(page).getByRole('region', { name: 'Show on each row' });
    await chips.getByRole('radio', { name: 'Default chips' }).focus();
    await page.keyboard.press('ArrowDown'); // chosen for this view: “+ Add” offered
    await chips.getByRole('button', { name: '+ Add' }).click();
    const popover = page.locator('.pk-popover');
    await expect(popover.getByRole('combobox')).toBeFocused(); // its field focused: the keyboard comes up after
    await page.evaluate(() => {
      // as iOS raises an iPad's keyboard sideways: the visual viewport shrinks, and says so
      Object.defineProperty(window.visualViewport, 'height', { value: 200, configurable: true }); // less room than its list: it scrolls
      window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('html')).toHaveAttribute('data-keyboard', ''); // `keyboard.ts` heard it
    await expect
      .poll(async () => {
        const b = (await popover.boundingBox())!;
        return Math.round(b.y + b.height);
      })
      .toBeLessThanOrEqual(200);
    expect((await popover.boundingBox())!.y).toBeGreaterThanOrEqual(0);
    await expect(popover.getByRole('combobox')).toBeInViewport({ ratio: 1 }); // its field above the keyboard
  });
  test('[UI-21] [UI-87] W3’s sweep: sideways the view editor’s two columns are on the screen, every control a finger’s size', async ({
    app: page,
  }) => {
    await openView(page, 'Today');
    await page.keyboard.press('/');
    const editor = viewEditor(page);
    await editor.getByRole('tab', { name: 'Builder' }).click();
    expect(await pastTheSides(page, '[role=form]')).toEqual([]);
    expect(await smallTargets(page, { within: '[role=form]', scroll: true })).toEqual({ small: [], unjudged: [] });
  });
});

test('[UI-85] [UI-26] [UI-50] R-316, D96, B-92: an iPad with no keys finds the re-nesting moves in a row’s long-press menu, after a task completed, and selects several (Select, taps, the bar)', async ({
  app: page,
}) => {
  const menu = page.getByRole('menu');
  // B-92: after a tap (here a checkbox's Complete) WebKit sends a mouse's move while the finger is held; it cancelled the long-press
  await row(page, 'Send invoice').getByRole('checkbox').tap();
  await expect(toast(page)).toContainText('Completed');
  await liftAndLetGo(row(page, 'Raw SQL WHERE through Kysely'), menu);
  await expect(menu.getByRole('menuitem', { name: 'Indent' })).toBeVisible(); // a drag's results, as on the phone
  await expect(menu.getByRole('menuitem', { name: 'Outdent' })).toBeVisible();
  await page.keyboard.press('Escape'); // the menu: a test's shortcut, not the path under test
  await startSelecting(page);
  const bar = selectionBar(page);
  await row(page, 'Relay on sync host').tap();
  await row(page, 'Call electrician').tap();
  await expect(bar.getByText(/selected$/)).toHaveText('2 tasks selected');
  // the bar at the bottom of the list's column, clear of the sidebar (review F2 of da621b1)
  const [barBox, column] = [(await bar.boundingBox())!, (await page.getByRole('main').boundingBox())!];
  expect([barBox.x, barBox.x + barBox.width]).toEqual([column.x, column.x + column.width]); // across the column, not the sidebar
  expect(Math.abs(barBox.y + barBox.height - (column.y + column.height))).toBeLessThan(2); // at its bottom (review F1 of 6726dcc)
  await bar.getByRole('button', { name: 'Complete' }).tap();
  await expect(toast(page)).toContainText('Completed 2 tasks');
  await expect(bar).toBeHidden(); // Complete ends the mode
});

test('[UI-85] [UI-25] R-316, D96: on an iPad the selection mode’s Done is in the header; the entry row’s parts each have Keep as text, as the sheet’s (review F4, F7 of da621b1)', async ({
  app: page,
}) => {
  await startSelecting(page);
  const bar = selectionBar(page);
  await page.getByRole('button', { name: 'Done', exact: true }).tap(); // no keys: no Esc, no Back
  await expect(bar).toBeHidden();
  await page.locator('.float-add').tap(); // the floating +: the entry row in the list (ADR 187)
  const field = entryRow(page);
  await field.tap(); // whether the + alone raises the keyboard is the owner's iPad check (progress.md)
  await page.keyboard.type('Call mum tomorrow #calls');
  await expect(page.getByRole('button', { name: /^Keep/ })).toHaveText([
    'Keep “tomorrow” as text',
    'Keep “#calls” as text',
  ]);
});
