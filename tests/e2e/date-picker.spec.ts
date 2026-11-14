import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { screenTitle } from './support/landmarks';
import { pickerOpen } from './support/entry';
import { storedTask, syncedChange } from './support/device';
import { mod } from './support/keys';
import { activeTitle, row, taskPane } from './support/rows';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';

const day = (page: Page, iso: string) => page.getByRole('dialog').locator(`[data-value="${iso}"]`);

test.describe('date picker calendar', () => {
  test('[UI-47] [CMD-14] a typed date shows in the calendar; Tab, arrows and Enter pick a day', async ({ keyboardOnly: page }) => {
    await page.keyboard.press('ArrowDown'); // the first task in Today (fixture date Sun 27 Sep 2026)
    await expect.poll(() => activeTitle(page)).toMatch(/^[^…]+$/);
    const title = String(await activeTitle(page));
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('application')).toBeVisible();
    await expect(dialog.locator('.dp-weekday').first()).toHaveText('Mon'); // week start defaults to Monday ([DATA-27])
    await expect(day(page, FIXTURE_TODAY)).toHaveClass(/today/);

    await page.keyboard.type('oct 5');
    await expect(dialog.locator('.dp-heading')).toHaveText('October 2026');
    await expect(day(page, '2026-10-05')).toHaveClass(/suggested/);

    await page.keyboard.press('Tab'); // into the calendar, on the typed date
    await expect(day(page, '2026-10-05')).toBeFocused();
    await page.keyboard.press('ArrowDown'); // a week later
    await expect(day(page, '2026-10-12')).toBeFocused();
    await page.keyboard.press('PageDown'); // a month later
    await expect(dialog.locator('.dp-heading')).toHaveText('November 2026');
    await expect(day(page, '2026-11-12')).toBeFocused();
    await page.keyboard.press('Shift+Tab'); // back to the text box
    await expect(page.getByRole('combobox', { name: 'Do date' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(day(page, '2026-11-12')).toBeFocused();
    await page.keyboard.press('Home'); // the week's first day (Monday)
    await expect(day(page, '2026-11-09')).toBeFocused();
    await page.keyboard.press('End');
    await expect(day(page, '2026-11-15')).toBeFocused();
    await page.keyboard.press('PageUp');
    await expect(dialog.locator('.dp-heading')).toHaveText('October 2026');
    await expect(day(page, '2026-10-15')).toBeFocused();
    await page.keyboard.press('PageDown');
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(day(page, '2026-11-11')).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, title)).toBeVisible();
    await page.keyboard.press('Space'); // the detail pane shows the new date
    await expect(taskPane(page)).toContainText('Wed 11 Nov');
  });

  test('[CMD-21] [UI-98] a time typed with the date is kept: the choice shows it, the task holds it, its chip and pane show it', async ({ keyboardOnly: page }) => {
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => activeTitle(page)).toMatch(/^[^…]+$/);
    const title = String(await activeTitle(page));
    await page.keyboard.press('Shift+D');
    await pickerOpen(page, 'Due date');
    await page.keyboard.type('fri 5pm'); // fixture date Sun 27 Sep 2026
    await expect(page.getByRole('option', { name: /^Fri 2 Oct 17:00/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await storedTask(page, title))?.times.due).toBe('17:00');
    expect((await storedTask(page, title))?.due).toBe('2026-10-02');
    await expect(row(page, title)).toContainText('Due Fri 17:00'); // [UI-12] [UI-98] its chip shows the time
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toContainText('Fri 2 Oct 17:00'); // and its pane
  });

  test('[CMD-57] [UI-47] the time box by keyboard: the line’s date and time, a bare hour alone, the time shown when it opens again, a pick held while it isn’t a time, and No time', async ({ keyboardOnly: page }) => {
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => activeTitle(page)).toMatch(/^[^…]+$/);
    const title = String(await activeTitle(page));
    const box = page.getByRole('dialog').getByRole('textbox', { name: 'Time' });
    await page.keyboard.press('Shift+D');
    await pickerOpen(page, 'Due date');
    await page.keyboard.type('fri 5pm'); // fixture date Sun 27 Sep 2026
    await page.keyboard.press('Tab'); // the calendar
    await page.keyboard.press('Tab'); // the time box
    await expect(box).toBeFocused();
    await page.keyboard.press('Enter'); // the box untouched: the line's date and time (review F1 of 96571b5)
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await storedTask(page, title))?.times.due).toBe('17:00');
    expect((await storedTask(page, title))?.due).toBe('2026-10-02');

    await page.keyboard.press('Shift+D');
    await pickerOpen(page, 'Due date');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(box).toHaveValue('17:00');
    await expect(box).toBeFocused(); // the FLAKY of 2026-11-14: keys sent before the focus reached the box went elsewhere
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type('9'); // a bare hour, nothing in the line: the time alone, the date kept
    await expect(box).toHaveValue('9');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await storedTask(page, title))?.times.due).toBe('09:00');
    expect((await storedTask(page, title))?.due).toBe('2026-10-02');

    await page.keyboard.press('Shift+D');
    await pickerOpen(page, 'Due date');
    await expect(box).toHaveValue('09:00');
    await page.keyboard.type('mon');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type('soon');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('combobox', { name: 'Due date' })).toBeFocused();
    await page.keyboard.press('Enter'); // the line's Monday waits: the box isn't a time
    await expect(page.getByRole('dialog').getByText('Not a time: try 9, 17:30 or 5pm')).toBeVisible();
    await expect(box).toBeFocused();
    await expect(page.getByRole('combobox', { name: 'Due date' })).toHaveValue('mon');
    await page.keyboard.press('Tab'); // No time: Monday's date without a time, as the line typed it
    await expect(page.getByRole('dialog').getByRole('button', { name: 'No time' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await storedTask(page, title))?.due).toBe('2026-09-28');
    expect((await storedTask(page, title))?.times.due).toBeNull();
  });

  test('@phone [CMD-57] the time box in the phone’s sheet: tapped, a time typed and return set it, the date kept', async ({ app: page }) => {
    await page.keyboard.press('Meta+3'); // Upcoming
    await row(page, 'Service the water purifier').tap(); // do date Wed 30 Sep
    await page.keyboard.press('d');
    const box = page.getByRole('dialog').getByRole('textbox', { name: 'Time' });
    await box.tap();
    await page.keyboard.type('9pm');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await storedTask(page, 'Service the water purifier'))?.times.do).toBe('21:00');
    expect((await storedTask(page, 'Service the water purifier'))?.do).toBe('2026-09-30');
  });

  test('[UI-47] the calendar starts on the current date, and clicking a day picks it', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+3`); // Upcoming
    await expect(screenTitle(page)).toHaveText('Upcoming'); // its row, not the last view's: the switch is queued, and ends that one's selection
    await row(page, 'Service the water purifier').click(); // do date Wed 30 Sep
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await expect(day(page, '2026-09-30')).toHaveAttribute('data-selected', 'true');
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(page.getByRole('dialog').locator('.dp-heading')).toHaveText('October 2026');
    await day(page, '2026-10-02').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('Space'); // the detail pane shows the new date
    await expect(taskPane(page)).toContainText('Fri 2 Oct');
  });

  test('[UI-47] the calendar follows the week-start setting', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('combobox', { name: 'Week starts on' }).selectOption({ label: 'Sunday' });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tree')).toBeVisible();
    await page.getByRole('treeitem').first().click();
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await expect(page.getByRole('dialog').locator('.dp-weekday').first()).toHaveText('Sun');
  });

  test('[UI-47] [DATA-27] a week start changed on another device moves the open calendar’s first day (R-11)', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('combobox', { name: 'Week starts on' }).selectOption({ label: 'Sunday' }); // writes the setting's row
    await page.keyboard.press('Escape');
    await page.getByRole('treeitem').first().click();
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    const first = page.getByRole('dialog').locator('.dp-weekday').first();
    await expect(first).toHaveText('Sun');
    await syncedChange(page, { setting: 'week_start', values: { value: '6' } }); // Saturday, from elsewhere
    await expect(first).toHaveText('Sat');
  });

  test('[UI-47] [CMD-21] Next week is the first day of next week by the week start (ADR 072)', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('combobox', { name: 'Week starts on' }).selectOption({ label: 'Sunday' });
    await page.keyboard.press('Escape');
    await page.getByRole('treeitem').first().click(); // fixture date Sun 27 Sep 2026: next week starts Sun 4 Oct, not Mon 28 Sep
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await page.getByRole('dialog').getByRole('option', { name: /^Next week/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toContainText('Sun 4 Oct');
    await page.keyboard.press('Escape');
    await page.keyboard.press('d'); // typed, the same date
    await pickerOpen(page, 'Do date');
    await page.keyboard.type('next week');
    await expect(day(page, '2026-10-04')).toHaveClass(/suggested/);
  });
});
