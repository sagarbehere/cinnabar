// [PROP-27] [CMD-57] A date property's value with a time (ADR 200 decision 16): set by keyboard in its picker, shown in the pane.
import { expect, test } from './support/fixtures';
import { syncedChange } from './support/device';
import { pickerOpen } from './support/entry';
import { activeTitle, taskPane } from './support/rows';

test('[PROP-27] [CMD-57] a date property’s picker takes a time with its date, the box shows it again, and the pane shows it', async ({
  keyboardOnly: page,
}) => {
  await syncedChange(page, { property: 'waiting_on', values: { type: 'date' } }); // the fixture's text property, a date property now
  await page.keyboard.press('ArrowDown'); // the first task in Today (fixture date Sun 27 Sep 2026)
  await expect.poll(() => activeTitle(page)).toMatch(/^[^…]+$/);
  const openPicker = async () => {
    await page.keyboard.press('.');
    await pickerOpen(page, 'Set a property');
    await page.keyboard.type('waiting');
    await page.keyboard.press('Enter');
    await pickerOpen(page, 'Waiting on');
  };
  await openPicker();
  await page.keyboard.type('fri 5pm');
  await expect(page.getByRole('option', { name: /^Fri 2 Oct 17:00/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(taskPane(page)).toContainText('2026-10-02 17:00');

  await openPicker();
  const box = page.getByRole('dialog').getByRole('textbox', { name: 'Time' });
  await page.keyboard.press('Tab'); // the calendar
  await page.keyboard.press('Tab'); // the time box
  await expect(box).toHaveValue('17:00');
  await page.keyboard.press('Escape');
});
