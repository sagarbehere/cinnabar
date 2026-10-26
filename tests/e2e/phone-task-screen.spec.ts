import { expect, test } from './support/fixtures';
import { palette } from './support/entry';
import { smallTargets } from './support/phone';
import { row } from './support/rows';

// [UI-84] [UI-32] B-70: a task's screen's controls are each a finger's press, at the smallest text size and the largest: the
// task's checkbox, each field's value (a date, a picker's, "Add tags"), a tag and its +, "Edit fields" and a yes/no box.

for (const size of [13, 24]) test(`@phone [UI-84] [UI-32] [UI-94] a task’s screen’s controls are a finger’s size at ${size}px`, async ({ app: page }) => {
  await palette(page, 'Text size');
  await page.keyboard.press(size === 13 ? 'Home' : 'End');
  await page.keyboard.press('Enter');
  const details = page.getByRole('complementary', { name: 'Task details' });
  // "Send invoice": dates set and not, P1, a yes/no (Urgent), no tags; "Pay property tax": a tag and its +.
  for (const title of ['Send invoice', 'Pay property tax']) {
    await expect(row(page, title).locator('.title')).toHaveCSS('font-size', `${size}px`);
    await row(page, title).tap();
    await page.keyboard.press('Space'); // the selected row's pane: its screen
    await expect(details.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
    expect(await smallTargets(page, { within: '[aria-label="Task details"]', scroll: true }), title).toEqual({ small: [], unjudged: [] });
    await details.getByRole('button', { name: 'Back' }).tap();
    await expect(details).toBeHidden();
  }
});
