import { expect, test } from './support/fixtures';
import { palette } from './support/entry';
import { smallTargets } from './support/phone';
import { queueIdle } from './support/queue';
import { row, taskPane } from './support/rows';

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
    await row(page, title).tap(); // [UI-84] a tap opens its screen
    await expect(details.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
    expect(await smallTargets(page, { within: '[aria-label="Task details"]', scroll: true }), title).toEqual({ small: [], unjudged: [] });
    await details.getByRole('button', { name: 'Back' }).tap();
    await expect(details).toBeHidden();
  }
});

// [UI-53] [CMD-44] B-113: Back closes the task's screen while its notes are typed in, with no blur first: what was typed
// is saved, as leaving the field saves it; so is the title.
test('@phone [UI-53] [CMD-44] notes and a title typed on a task’s screen are kept when Back closes it', async ({ app: page }) => {
  await row(page, 'Send invoice').tap();
  const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
  await notes.click();
  await notes.fill('Attach the timesheet');
  await page.goBack(); // the focus still in Notes
  await expect(taskPane(page)).toBeHidden();
  await queueIdle(page);
  await row(page, 'Send invoice').tap();
  await expect(notes).toHaveValue('Attach the timesheet');
  const title = taskPane(page).getByRole('textbox', { name: 'Title' });
  await title.click();
  await title.fill('Send invoice to Acme');
  await page.goBack();
  await expect(row(page, 'Send invoice to Acme')).toBeVisible();
});
