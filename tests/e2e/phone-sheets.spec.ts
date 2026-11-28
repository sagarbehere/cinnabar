import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { screenTitle, viewsBack } from './support/landmarks';
import { palette } from './support/entry';
import { row } from './support/rows';
import { openSyncSetup } from './support/sync';
import { smallTargets } from './support/phone';
import { TEXT_SIZES } from '../../packages/core/src/commands/text-size';

// [UI-88] ADR 172 decision 5: on the phone every dialog is a sheet across the screen, from the bottom, whatever it holds;
// and [UI-32] (B-70) nothing in one is too small for a finger, at the smallest text size and at the largest ([UI-94]).
// "Working…" is the same sheet (`.modal-dialog`), drawn only while a long command runs.
const RELAY = 'ws://127.0.0.1:9'; // a port nothing listens on: the sheets are what is tested, not the sync

/** The sheet spans the screen and meets its bottom; whatever can be pressed in it, each scrolled into view, is large enough and in reach. */
async function expectSheet(page: Page, sheet: Locator, where: string) {
  await expect(sheet, where).toBeVisible();
  const box = await sheet.boundingBox();
  const screen = page.viewportSize();
  expect(
    [box?.x, box?.width, Math.round((box?.y ?? 0) + (box?.height ?? 0))],
    `${where}: across the screen, from its bottom`,
  ).toEqual([0, screen?.width, screen?.height]);
  // a sheet taller than the room it has scrolls, as a picker's list does: each control is brought into view
  expect(await smallTargets(page, { within: '[role=dialog], [role=alertdialog]', scroll: true }), where).toEqual({
    small: [],
    unjudged: [],
  });
}

for (const size of [TEXT_SIZES.min, TEXT_SIZES.max])
  test(`@phone [UI-88] [UI-32] [UI-94] every dialog is a sheet from the bottom, its controls a finger’s size, at ${size}px`, async ({
    app: page,
  }) => {
    const dialog = page.getByRole('dialog');
    await palette(page, 'Text size');
    await page.keyboard.press(size === TEXT_SIZES.min ? 'Home' : 'End');
    await expectSheet(page, page.getByRole('dialog', { name: 'Text size' }), 'the text size panel');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', `${size}px`);

    await page.keyboard.press('Meta+k');
    await expectSheet(page, dialog, 'the palette');
    await page.keyboard.press('Escape');

    await row(page, 'Evolu spike').getByRole('checkbox').tap(); // [TREE-11] a parent asks first
    await expectSheet(page, page.getByRole('alertdialog'), 'the question');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toBeHidden();

    await page.keyboard.press('Meta+3'); // Upcoming
    await row(page, 'Service the water purifier').tap();
    await page.keyboard.press('d');
    await expect(dialog.locator('.dp-heading')).toBeVisible();
    await expectSheet(page, dialog, 'a date picker, its calendar');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.keyboard.press('r'); // [UI-102] the repeat builder, by a month's days: its grid the widest
    await page.keyboard.type('every month on the 31st');
    await dialog.getByRole('option', { name: 'Custom…' }).tap();
    await expect(dialog.getByRole('group', { name: 'Days of the month' })).toBeVisible();
    await expectSheet(page, dialog, 'the repeat builder');
    await page.keyboard.press('Escape'); // back to the picker
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await openSyncSetup(page);
    await expectSheet(page, dialog, 'Set up sync');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('textbox', { name: 'Recovery phrase' })).toBeFocused();
    await expectSheet(page, dialog, 'Join');
    await page.keyboard.press('Escape'); // back to the ways
    await expect(dialog.getByRole('radio').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await openSyncSetup(page);
    await page.keyboard.press('Enter'); // Sync this account
    await expectSheet(page, dialog, 'the relay');
    await page.keyboard.type(RELAY);
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('list', { name: 'Recovery phrase' }).getByRole('listitem')).toHaveCount(24);
    await expectSheet(page, dialog, 'the recovery phrase');
    await page.keyboard.press('Enter'); // Start syncing
    await expect(dialog).toBeHidden();

    await palette(page, 'Add a device');
    await expectSheet(page, dialog, 'Add a device');
    await page.keyboard.press('Enter'); // Show the code
    await expect(dialog.getByRole('img', { name: /QR code/ })).toBeVisible();
    await expectSheet(page, dialog, 'the code');
    await page.keyboard.press('w');
    await expectSheet(page, dialog, 'the code’s words');
  });

// [UI-94] The owner's iPhone (2026-10-31): the text size slider's knob didn't move under a finger. A modal dialog locks
// the page's scrolling, and on iOS that lock cancels every touch move outside a scroller (Reka's `useBodyScrollLock`),
// a slider's drag with them; the slider's own moves don't reach it.
test('@phone [UI-94] the text size slider drags under a finger in its sheet: its touch moves are not cancelled', async ({
  app: page,
}) => {
  await palette(page, 'Text size');
  const slider = page.getByRole('slider', { name: 'Text size' });
  await expect(slider).toBeVisible();
  const cancelled = await slider.evaluate((el) => {
    const move = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
    el.dispatchEvent(move);
    return move.defaultPrevented;
  });
  expect(cancelled).toBe(false);
});

// [UI-94] The icons follow the text size too (the owner, 2026-10-31): as drawn at the default, larger at 24px.
test('@phone [UI-94] the views screen’s icons grow with the text size, as drawn at the default', async ({
  app: page,
}) => {
  await viewsBack(page).tap();
  const settingsIcon = page.getByRole('button', { name: /^Settings/ }).locator('svg.icon');
  const width = async () => (await settingsIcon.boundingBox())!.width;
  // its size at the default title: its step's length (`--icon-size`, a `tokens.css` step), before the text size scales it
  const drawn = await settingsIcon.evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue('--icon-size')));
  expect(await width()).toBeCloseTo(drawn, 0); // the default size: as drawn
  await palette(page, 'Text size');
  await page.keyboard.press('End'); // 24px
  await page.keyboard.press('Escape');
  expect(await width()).toBeCloseTo((drawn * 24) / 17, 0);
});

/** [UI-88] `--top-haze` on the marked root (`tokens.css`), which design.test.ts reads there. */
const HAZE_PX = 28;

// [UI-88] The iPhone check's L1: an iPhone's installed app leaves room under the top inset, upright (`--top-haze`, on the
// root `markHazedTop` marks: arrangement.test.ts, design.test.ts), and every screen's bar keeps below it.
test('@phone [UI-88] the room under the top inset of an iPhone’s installed app keeps a view’s bar, its name’s tall letters included, and a task’s out of it', async ({
  app: page,
}) => {
  await page.evaluate(() => document.documentElement.toggleAttribute('data-hazed-top', true)); // as `markHazedTop` marks an installed app
  await expect(page.locator('#app')).toHaveCSS('padding-top', `${HAZE_PX}px`);
  const top = async (l: Locator) => (await l.boundingBox())!.y;
  expect(await top(viewsBack(page))).toBeGreaterThanOrEqual(HAZE_PX);
  expect(await top(screenTitle(page))).toBeGreaterThanOrEqual(HAZE_PX); // the name in the bar (ADR 193): its box holds its ascenders
  await row(page, 'Send invoice').locator('.title').tap();
  const back = page.getByRole('complementary', { name: 'Task details' }).getByRole('button', { name: 'Back' });
  await expect(back).toBeVisible();
  expect(await top(back)).toBeGreaterThanOrEqual(HAZE_PX);
});

// [UI-88] The sheet stands on the on-screen keyboard while it is up (`--keyboard-inset`, which `keyboard.ts` keeps from
// the visual viewport, unit-tested there), and the app, the sheets and the toasts keep clear of the safe-area insets
// (`--safe-…`, from `env()`, which a browser here reports as 0: set by hand, as an iPhone's would be).
test('@phone [UI-88] a sheet and a toast sit on the on-screen keyboard; the app, a sheet and a toast keep clear of the home indicator', async ({
  app: page,
}) => {
  const set = (name: string, value: string) =>
    page.evaluate(([n, v]) => document.documentElement.style.setProperty(n, v), [name, value] as const);
  await set('--safe-bottom', '34px');
  await set('--safe-top', '59px');
  await expect(page.locator('#app')).toHaveCSS('padding-top', '59px');
  await expect(page.locator('#app')).toHaveCSS('padding-bottom', '34px');
  await openSyncSetup(page);
  const sheet = page.getByRole('dialog');
  await expect(sheet).toHaveCSS('padding-bottom', '54px'); // its own 20px, and the home indicator's
  const screen = page.viewportSize()?.height ?? 0;
  await set('--keyboard-inset', '336px');
  await expect
    .poll(async () => Math.round(await sheet.evaluate((el) => el.getBoundingClientRect().bottom)))
    .toBe(screen - 336);
  await expect(sheet).toHaveCSS('padding-bottom', '20px'); // the keyboard covers the home indicator
  await page.keyboard.press('Escape'); // back to Settings → Sync, which it opened
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+k'); // the palette: its list gives way, the sheet itself doesn't scroll its field away (review F2 of 5ae7ee2)
  const palette = page.getByRole('dialog');
  await expect.poll(() => palette.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await expect
    .poll(async () => Math.round(await palette.evaluate((el) => el.getBoundingClientRect().bottom)))
    .toBe(screen - 336);
  await expect(palette.getByRole('combobox')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await set('--keyboard-inset', '0px');
  await row(page, 'Send invoice').getByRole('checkbox').tap();
  const toast = page.getByRole('status', { name: 'Notifications' }).locator('.toast');
  await expect(toast).toBeVisible();
  // [UI-88] R-274: on the phone a toast stands above the + (`--fab-room`, read from the page: R-284)
  const overPlus = await page.evaluate(() => {
    // a calc() of the +'s tokens, resolved as the page lays it out
    const probe = document.body.appendChild(document.createElement('div'));
    probe.style.height = 'var(--fab-room)';
    const h = probe.getBoundingClientRect().height;
    probe.remove();
    return h;
  });
  expect(overPlus).toBeGreaterThan(0);
  expect(Math.round(await toast.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom))).toBe(overPlus + 34);
  await set('--keyboard-inset', '336px'); // R-273: the toast and its Undo stand on the keyboard, as a sheet does
  await expect
    .poll(async () => Math.round(await toast.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom)))
    .toBe(overPlus + 336);
});

test('@phone [UI-88] a picker that stays open after a pick hosts its toasts: each pick’s Undo is in the sheet, a finger’s press, and works (review F2 of bc3b71d)', async ({
  app: page,
}) => {
  await row(page, 'Send invoice').tap(); // [UI-84] a tap opens its screen
  const details = page.getByRole('complementary', { name: 'Task details' });
  await details.getByRole('button', { name: 'Add tags' }).tap(); // it has none
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('option').first().tap();
  const toast = sheet.getByRole('status', { name: 'Notifications' });
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expectSheet(page, sheet, 'the tag picker with a toast');
  await toast.getByRole('button', { name: 'Undo' }).tap();
  await expect(sheet).toBeVisible(); // the picker stays
  await expect(sheet.getByRole('combobox')).toBeFocused(); // the press left the focus in its field
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(details.getByRole('button', { name: 'Add tags' })).toBeVisible(); // none again
});
