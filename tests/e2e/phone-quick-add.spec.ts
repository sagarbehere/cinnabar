import { APP, expect, test, loadPage } from './support/fixtures';
import { queueIdle } from './support/queue';
import { openQuickAdd, palette, quickAddField, quickAddSheet } from './support/entry';
import { smallTargets } from './support/phone';
import { TOAST_PHONE_MS } from '../../packages/ui/src/logic/timing';
import { row, taskPane } from './support/rows';
import { tapAsIOSDelivers } from './support/touch';
import { TEXT_SIZES } from '../../packages/core/src/commands/text-size';

// [UI-25] ADR 172, D75: on the phone the entry row is a sheet, opened by the floating +, by N and by New subtask. Its
// text, keys and placement are the entry row's ([CMD-27]–[CMD-43]), tested there; this proves the sheet's own parts.

test('@phone [UI-25] the floating + opens the sheet: a tap in the text places the caret, each part has its own Keep as text, Add another stays open and Add closes', async ({
  app: page,
}) => {
  const sheet = quickAddSheet(page);
  const field = quickAddField(page);
  await openQuickAdd(page);
  await expect(sheet).toBeVisible();
  const add = sheet.getByRole('button', { name: 'Add', exact: true });
  const another = sheet.getByRole('button', { name: 'Add another' });
  await expect(add).toBeDisabled();
  // with a keyboard, a key on a button is the button's, never the list's (review F1 of 66e33f7); first, before any task
  // is added, so no refocus of the field after a new row is still to come
  await page.keyboard.type('Buy milk');
  await another.focus();
  await page.keyboard.press('Tab');
  await expect(add).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await page.keyboard.type('#calls');
  await expect(sheet.getByText('Needs a title')).toBeVisible(); // [CMD-36] nothing left for a title: neither creates
  await expect(add).toBeDisabled();
  await field.fill('');
  await page.keyboard.type('Call mum tomorrow #calls');
  const part = await sheet.locator('.qe-tint', { hasText: 'tomorrow' }).boundingBox(); // the tint drawn under the text
  await page.touchscreen.tap(part!.x + part!.width / 2, part!.y + part!.height / 2); // OQ-26 (a): on the part, the caret alone
  await expect(sheet.getByRole('button', { name: /^Keep/ })).toHaveText([
    'Keep “tomorrow” as text',
    'Keep “#calls” as text',
  ]);
  await sheet.getByRole('button', { name: 'Keep “tomorrow” as text' }).tap();
  await expect(sheet.getByText('“tomorrow” kept as text')).toBeVisible();
  await expect(field).toBeFocused(); // the keyboard stays up
  await another.tap();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await page.keyboard.type('Buy bread');
  await add.tap();
  await expect(sheet).toBeHidden();
  await expect(row(page, 'Call mum tomorrow')).toBeVisible();
  await expect(row(page, 'Buy milk')).toBeVisible(); // Enter on Add another made it
  await expect(row(page, 'Buy bread')).toBeVisible();
});

// [UI-25] B-118: a finger's tap outside the sheet only closes it, as outside a menu (B-107). On the owner's iPhone the sheet
// closed at the tap's lift, and the click iOS sent then reached the row under where the sheet had been: its screen opened.
test('@phone [UI-25] a tap outside the sheet, on a row or its circle, only closes it: no screen opens, nothing completes', async ({
  app: page,
}) => {
  for (const on of ['row', 'circle'] as const) {
    const other = row(page, 'Send invoice');
    const landed = await (on === 'circle' ? other.getByRole('checkbox') : other.locator('.title')).elementHandle(); // found before: the open sheet hides the rest from the accessibility tree
    await openQuickAdd(page);
    await tapAsIOSDelivers(landed!);
    await expect(quickAddSheet(page)).toBeHidden();
    await queueIdle(page); // what the tap would have run has run
    await expect(other.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    await expect(taskPane(page)).toBeHidden(); // no task's screen opened
  }
});

test('@phone [UI-25] [CMD-43] a completion chosen in the sheet goes into the text, and the sheet stays (review F1 of 6f2a6ff)', async ({
  app: page,
}) => {
  await openQuickAdd(page);
  await page.keyboard.type('Call mum #');
  const list = page.getByRole('listbox', { name: /^New (sub)?task title$/ });
  await expect(list).toBeVisible();
  await list.getByRole('option').first().tap();
  await expect(quickAddSheet(page)).toBeVisible();
  await expect(quickAddField(page)).toHaveValue(/^Call mum #\S+ ?$/);
  await expect(quickAddField(page)).toBeFocused(); // the keyboard stays up
  await expect(list).toBeHidden();
});

test('@phone [UI-25] [UI-87] New subtask on a task’s screen opens the same sheet; Back closes it, creating nothing', async ({
  app: page,
}) => {
  const details = page.getByRole('complementary', { name: 'Task details' });
  await row(page, 'Send invoice').tap(); // [UI-84] a tap opens its screen
  await details.getByRole('button', { name: 'Task actions' }).tap();
  await page.getByRole('menuitem', { name: /New subtask/ }).tap();
  const sheet = quickAddSheet(page);
  await expect(sheet).toHaveAccessibleName('New subtask');
  await page.keyboard.type('Attach the receipt');
  await page.goBack(); // iOS's edge swipe: Esc's, which keeps nothing typed ([CMD-27])
  await expect(sheet).toBeHidden();
  await expect(details).toBeVisible(); // the sheet alone
  await page.goBack();
  await expect(row(page, 'Attach the receipt')).toHaveCount(0);
  await page.keyboard.press('n'); // N from the list: the sheet too, beside the selected task
  await expect(sheet).toBeVisible();
  await page.keyboard.type('Water the plants');
  await page.keyboard.press('Enter'); // the keyboard's return: Add
  await expect(sheet).toBeHidden();
  await expect(row(page, 'Water the plants')).toBeVisible();
});

// [UI-32] [UI-94] B-70: the sheet's controls a finger's size, at the smallest text size and the largest.
for (const size of [TEXT_SIZES.min, TEXT_SIZES.max])
  test(`@phone [UI-25] [UI-32] [UI-94] the sheet’s controls are a finger’s size, the floating + too, at ${size}px`, async ({
    app: page,
  }) => {
    await palette(page, 'Text size');
    await page.keyboard.press(size === TEXT_SIZES.min ? 'Home' : 'End');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', `${size}px`);
    const plus = page.getByRole('button', { name: 'New task' }); // the floating +, the phone's one
    const box = await plus.boundingBox();
    expect([box?.width, box?.height]).toEqual([56, 56]);
    await plus.tap();
    await page.keyboard.type('Call mum tomorrow #calls');
    await expect(quickAddSheet(page).getByRole('button', { name: /^Keep/ })).toHaveCount(2);
    expect(await smallTargets(page, { within: '[role=dialog]', scroll: true })).toEqual({ small: [], unjudged: [] });
  });

test('@phone [UI-88] [UI-25] Add another’s toast shows in the sheet, its Undo a finger’s press that takes the task back; after Add a toast stands above the + (R-274)', async ({
  app: page,
}) => {
  const sheet = quickAddSheet(page);
  await openQuickAdd(page);
  await page.keyboard.type('Buy milk');
  await sheet.getByRole('button', { name: 'Add another' }).tap();
  const toast = sheet.getByRole('status', { name: 'Notifications' });
  await expect(toast).toContainText('Buy milk'); // in the sheet: a modal hides and blocks what is outside it
  const title = await sheet.getByRole('heading', { name: 'New task' }).boundingBox();
  const shown = await toast.locator('.toast').boundingBox();
  expect(shown!.y + shown!.height).toBeLessThanOrEqual(title!.y); // above its title, covering none of the sheet
  expect(await smallTargets(page, { within: '[role=dialog]', scroll: true })).toEqual({ small: [], unjudged: [] });
  await toast.getByRole('button', { name: 'Undo' }).tap();
  await expect(row(page, 'Buy milk')).toHaveCount(0);
  await expect(quickAddField(page)).toBeFocused(); // the sheet stays, its keyboard up
  await page.keyboard.type('Call the electrician about the inverter before the weekend');
  await sheet.getByRole('button', { name: 'Add', exact: true }).tap();
  await expect(sheet).toBeHidden();
  const plus = page.getByRole('button', { name: 'New task' });
  await expect(page.getByRole('status', { name: 'Notifications' })).toContainText('Call the electrician');
  const toastBox = await page.getByRole('status', { name: 'Notifications' }).locator('.toast').boundingBox();
  const plusBox = await plus.boundingBox();
  expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(plusBox!.y); // above the +, never over it
});

test('@phone [UI-72] [UI-88] a hold on a toast in the sheet ends when the sheet closes: 2 s later it goes (review F2 of a6e72ff)', async ({
  page,
}) => {
  await page.clock.install(); // the phone's 3 s on Playwright's clock
  await loadPage(page, APP);
  await expect(page.getByRole('treeitem').first()).toBeVisible();
  const sheet = quickAddSheet(page);
  await openQuickAdd(page);
  await page.keyboard.type('Buy milk');
  await sheet.getByRole('button', { name: 'Add another' }).tap();
  await sheet.getByRole('button', { name: 'Undo' }).focus(); // a hold: focus inside it
  await queueIdle(page);
  await page.goBack(); // the sheet closes and the toast moves to the page's bottom, with no leave event
  await expect(sheet).toBeHidden();
  const toast = page.getByRole('status', { name: 'Notifications' });
  await expect(toast).toContainText('Buy milk');
  await page.clock.runFor(TOAST_PHONE_MS);
  await expect(toast).toBeEmpty();
});

test('@phone [UI-25] [CMD-43] the completion list follows its field when the keyboard comes up while it is open (R-275)', async ({
  app: page,
}) => {
  await openQuickAdd(page);
  await page.keyboard.type('Call mum #');
  const list = page.getByRole('listbox', { name: /^New (sub)?task title$/ });
  await expect(list).toBeVisible();
  const field = quickAddField(page);
  /** The gap between the list and its field, whichever side the list is on. */
  const gap = async () => {
    const [l, f] = [await list.boundingBox(), await field.boundingBox()];
    return Math.round(l!.y + l!.height <= f!.y ? f!.y - (l!.y + l!.height) : l!.y - (f!.y + f!.height));
  };
  const beside = async () => {
    const g = await gap();
    return g >= 0 && g <= 4;
  }; // next to its field, not over it
  await expect.poll(beside).toBe(true);
  const fieldAt = (await field.boundingBox())!.y;
  // the keyboard comes up: the visual viewport says it resized, and the sheet stands on it (`--keyboard-inset`; set after
  // the event, which the app's own `followKeyboard` also hears and answers from the real, unchanged viewport)
  await page.evaluate(() => {
    window.visualViewport?.dispatchEvent(new Event('resize'));
    document.documentElement.style.setProperty('--keyboard-inset', '336px');
  });
  await expect.poll(async () => fieldAt - (await field.boundingBox())!.y).toBe(336); // the field went up with the sheet
  await expect.poll(beside).toBe(true); // and the list went with it
});

// [UI-68] [UI-25] B-111: a long title wraps in the sheet, the field growing with it and its tints drawn on the right line;
// a line break pasted is a space, and the completion list hangs under the word's own line.
test('@phone [UI-68] [UI-25] a long title wraps onto more lines as it is typed, its tints with it; a pasted line break is a space', async ({
  app: page,
}) => {
  const field = quickAddField(page);
  await openQuickAdd(page);
  const oneLine = (await field.boundingBox())!.height;
  await page.keyboard.type('Plan the quarterly offsite with the whole team in Lisbon tomorrow');
  const box = (await field.boundingBox())!;
  expect(box.height).toBeGreaterThan(oneLine * 1.5); // more lines, the field taller
  expect(await field.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true); // nothing scrolled out sideways
  const tint = (await quickAddSheet(page).locator('.qe-tint', { hasText: 'tomorrow' }).boundingBox())!;
  expect(tint.y).toBeGreaterThan(box.y + oneLine / 2); // the tint on a later line, where its word is
  expect(tint.y + tint.height).toBeLessThanOrEqual(box.y + box.height);

  await field.fill('');
  await field.evaluate((el: HTMLTextAreaElement) => {
    el.value = 'Buy milk\nand bread';
    el.dispatchEvent(new Event('input', { bubbles: true })); // a paste's input event
  });
  await expect(field).toHaveValue('Buy milk and bread');

  await page.keyboard.press('End');
  await page.keyboard.type(' and eggs for the whole week #');
  const list = page.getByRole('listbox');
  await expect(list).toBeVisible();
  const anchor = (await quickAddSheet(page).locator('.qe-anchor').boundingBox())!;
  const listBox = (await list.boundingBox())!;
  expect(listBox.y >= anchor.y + anchor.height || listBox.y + listBox.height <= anchor.y).toBe(true); // under or above the word's line, never over it
});
