import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { palette } from './support/entry';
import { screenTitle, toast, tokenColour } from './support/landmarks';
import { SELECTION_BAR_LABEL, selectionBar, smallTargets, startSelecting } from './support/phone';
import { row, taskPane as details } from './support/rows';
import { TEXT_SIZES } from '../../packages/core/src/commands/text-size';

// [UI-85] ADR 173 decision 4, D80: the phone's selection mode. Its rules are the store's and the tap's (`selection-mode.test.ts`,
// `click-intent.test.ts`): this proves the wiring, and presses each of its controls (ADR 173 decision 8).

/** The bar's count of what is selected. */
const count = (page: Page) => selectionBar(page).getByText(/selected$/);

test('@phone [UI-85] Select: a tap and a tap on a checkbox select, nothing opens; Complete acts on both and ends the mode', async ({
  app: page,
}) => {
  await expect(page.getByRole('button', { name: 'New task' })).toBeVisible();
  await startSelecting(page);
  await expect(count(page)).toHaveText('0 tasks selected');
  await expect(selectionBar(page).getByRole('button', { name: 'Complete' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'New task' })).toBeHidden(); // the bar in the +'s place
  await row(page, 'Call electrician').tap();
  await expect(row(page, 'Send invoice').getByRole('checkbox')).toHaveCount(0); // drawn, not a control: nothing a screen reader could complete (R-292)
  const checkbox = row(page, 'Send invoice').locator('.checkbox');
  await checkbox.evaluate((el) => el.scrollIntoView({ block: 'center' })); // clear of the selection bar, whatever the list's length
  const box = await checkbox.boundingBox(); // the tap at it is the row's
  if (!box) throw new Error('no checkbox drawn');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(count(page)).toHaveText('2 tasks selected');
  await expect(details(page)).toBeHidden();
  await row(page, 'Send invoice').tap(); // out again
  await expect(count(page)).toHaveText('1 task selected');
  await row(page, 'Send invoice').tap();
  await selectionBar(page).getByRole('button', { name: 'Complete' }).tap();
  await expect(toast(page)).toContainText('Completed 2 tasks');
  await expect(selectionBar(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'New task' })).toBeVisible(); // the + back
  await expect(page.locator('.row.selected')).toHaveCount(0);
});

test('@phone [UI-85] [UI-87] More opens the pane for several on its screen; Back closes it, then the mode, emptying the selection', async ({
  app: page,
}) => {
  await startSelecting(page);
  await row(page, 'Call electrician').tap();
  await row(page, 'Send invoice').tap();
  await selectionBar(page).getByRole('button', { name: 'More' }).tap();
  await expect(details(page)).toContainText('2 tasks selected'); // the pane for several, its title
  await page.goBack();
  await expect(count(page)).toHaveText('2 tasks selected'); // back in the mode
  await page.goBack();
  await expect(selectionBar(page)).toBeHidden();
  await expect(screenTitle(page)).toHaveText('Today'); // the list, not the views screen
  await expect(page.locator('.row.selected')).toHaveCount(0);
});

test('@phone [UI-85] Done ends the mode; Move to… cancelled keeps it; Delete acts on the selection and ends it', async ({
  app: page,
}) => {
  await startSelecting(page);
  await row(page, 'Call electrician').tap();
  await page.getByRole('button', { name: 'Done' }).tap();
  await expect(selectionBar(page)).toBeHidden();
  await expect(page.locator('.row.selected')).toHaveCount(0);
  await row(page, 'Call electrician').tap(); // outside the mode: its screen
  await details(page).getByRole('button', { name: 'Back' }).tap();
  await expect(details(page)).toBeHidden();
  await startSelecting(page);
  await row(page, 'Call electrician').tap();
  await selectionBar(page).getByRole('button', { name: 'Move to…' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape'); // the picker, cancelled: the mode and its selection stay (R-290)
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(count(page)).toHaveText('1 task selected');
  // what deletes is in red, the rest isn't (ADR 104)
  const red = await tokenColour(page, 'red');
  await expect(selectionBar(page).getByRole('button', { name: 'Delete' })).toHaveCSS('color', red);
  await expect(selectionBar(page).getByRole('button', { name: 'Move to…' })).not.toHaveCSS('color', red);
  await selectionBar(page).getByRole('button', { name: 'Delete' }).tap();
  await expect(toast(page)).toContainText('Deleted');
  await expect(row(page, 'Call electrician')).toHaveCount(0);
  await expect(selectionBar(page)).toBeHidden();
});

// [UI-32] [UI-94] the bar's controls a finger's size, at the smallest text size and the largest.
for (const size of [TEXT_SIZES.min, TEXT_SIZES.max])
  test(`@phone [UI-85] [UI-32] [UI-94] the selection bar’s controls are a finger’s size at ${size}px`, async ({
    app: page,
  }) => {
    await palette(page, 'Text size');
    await page.keyboard.press(size === TEXT_SIZES.min ? 'Home' : 'End');
    await page.keyboard.press('Enter');
    await startSelecting(page);
    await row(page, 'Send invoice').tap();
    await expect(selectionBar(page)).toBeVisible(); // the bar judged, not only the header (a selector that matches part judges part)
    expect(await smallTargets(page, { within: `[aria-label="${SELECTION_BAR_LABEL}"], .view-header` })).toEqual({
      small: [],
      unjudged: [],
    });
  });
