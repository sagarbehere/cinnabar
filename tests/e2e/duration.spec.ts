// [PROP-20] A duration is typed the same way everywhere, and text that isn't one never clears it.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { storedTask } from './support/device';
import { pickerOpen } from './support/entry';
import { queueIdle } from './support/queue';
import { row, taskPane } from './support/rows';

/** "Send invoice" has an estimate of 30 minutes in the fixture. */
const estimate = async (page: Page) => (await storedTask(page, 'Send invoice'))?.props.estimate ?? null;

async function openEstimatePicker(page: Page) {
  await row(page, 'Send invoice').click();
  await page.keyboard.press('.');
  await pickerOpen(page, 'Set a property');
  await page.keyboard.type('estimate');
  await page.keyboard.press('Enter');
  await pickerOpen(page, 'Estimate');
}

test('[PROP-20] the property picker: text that isn’t a duration offers nothing and never clears the value', async ({
  app: page,
}) => {
  expect(await estimate(page)).toBe(30);
  await openEstimatePicker(page);
  await page.keyboard.type('soon');
  await expect(page.getByRole('option', { name: /Not a duration/ })).toHaveAttribute('data-disabled', '');
  await page.keyboard.press('Enter');
  await queueIdle(page); // a pick the picker refused queued nothing
  expect(await estimate(page)).toBe(30); // before the fix, this cleared it
  await page.keyboard.press('Escape');
});

test('[PROP-20] the property picker reads "1 hour 30 minutes" like quick entry does', async ({ app: page }) => {
  await openEstimatePicker(page);
  await page.keyboard.type('1 hour 30 minutes');
  await expect(page.getByRole('option', { name: /Set to 1h 30m/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(() => estimate(page)).toBe(90);
});

test('[PROP-20] the detail pane keeps text that isn’t a duration, says so, and reads words', async ({ app: page }) => {
  await row(page, 'Send invoice').dblclick();
  const field = taskPane(page).getByRole('textbox', { name: 'Estimate' });
  await expect(field).toHaveValue('30m');
  await field.fill('soon');
  await field.press('Enter');
  await expect(taskPane(page).getByText('Not a duration: 15m, 1h 30m…')).toBeVisible();
  await expect(field).toHaveAccessibleDescription('Not a duration: 15m, 1h 30m…'); // the note's words, not a name of the note's own (R-241)
  await expect(field).toHaveValue('soon');
  expect(await estimate(page)).toBe(30);
  await field.fill('2 hours');
  await expect(taskPane(page).getByText('Not a duration')).toHaveCount(0);
  await field.press('Enter');
  await expect.poll(() => estimate(page)).toBe(120);
});
