import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { screenTitle } from './support/landmarks';
import { pickerOpen } from './support/entry';
import { storedTask, syncedChange } from './support/device';
import { mod } from './support/keys';
import { activeTitle, row, taskPane } from './support/rows';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { openSettings, openViewByKey } from './support/screens';

const day = (page: Page, iso: string) => page.getByRole('dialog').locator(`[data-value="${iso}"]`);
/** The week set to start on Sunday in Settings, then the first task's do date picker opened by its key. */
async function sundayWeekPicker(page: Page) {
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Week starts on' }).selectOption({ label: 'Sunday' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tree')).toBeVisible();
  await page.getByRole('treeitem').first().click();
  await page.keyboard.press('d');
  await pickerOpen(page, 'Do date');
}

test.describe('date picker calendar', () => {
  test('[UI-47] [CMD-14] a typed date shows in the calendar; Tab, arrows and Enter pick a day', async ({
    keyboardOnly: page,
  }) => {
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

  test('[CMD-21] [UI-98] a time typed with the date is kept: the choice shows it, the task holds it, its chip and pane show it', async ({
    keyboardOnly: page,
  }) => {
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

  test('[CMD-57] [UI-47] the time box by keyboard: the line’s date and time, a bare hour alone, the time shown when it opens again, a pick held while it isn’t a time, and No time', async ({
    keyboardOnly: page,
  }) => {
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

  test('@phone [CMD-57] the time box in the phone’s sheet: tapped, a time typed and return set it, the date kept', async ({
    app: page,
  }) => {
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

  // [UI-121] ADR 261: the phone's date picker opens without the keyboard; while typing, its calendar steps aside. No
  // browser here has an on-screen keyboard: it is raised and lowered as iOS does it, the visual viewport shrinking and
  // saying so, which `keyboard.ts` measures (nothing set by hand), as `ipad.spec.ts`'s test of a placed popover does. On the installed
  // app's whole screen (an iPhone 15's, 393 by 852): a Safari tab's toolbars leave less, and there the list scrolls ([UI-88]).
  test.describe('the phone’s date picker (ADR 261)', () => {
    test.use({ viewport: { width: 393, height: 852 } });
    /** An iPhone's on-screen keyboard's height, with its bar. */
    const keyboardHeight = 336;
    /** The phone's Do date picker of a task in Upcoming, opened by its key; its dialog. */
    const doDatePicker = async (page: Page) => {
      await page.keyboard.press('Meta+3'); // Upcoming
      await row(page, 'Service the water purifier').tap(); // do date Wed 30 Sep
      await page.keyboard.press('d');
      return page.getByRole('dialog');
    };

    test('@phone [UI-121] [UI-47] a date picker opens with its sheet focused and everything in view; while typing the calendar steps aside, and its icon brings it back', async ({
      app: page,
    }) => {
      const keyboard = (up: boolean) =>
        page.evaluate(
          (h) => {
            if (h === null)
              Reflect.deleteProperty(window.visualViewport!, 'height'); // its own height again
            else Object.defineProperty(window.visualViewport, 'height', { value: h, configurable: true });
            window.visualViewport!.dispatchEvent(new Event('resize'));
          },
          up ? (page.viewportSize()?.height ?? 0) - keyboardHeight : null,
        );
      const dialog = await doDatePicker(page);
      const field = dialog.getByRole('combobox', { name: 'Do date' });
      const box = dialog.getByRole('textbox', { name: 'Time' });
      const icon = dialog.getByRole('button', { name: 'Calendar' });
      await expect(dialog).toBeFocused(); // the sheet, not its field: no keyboard over the shortcuts
      await expect(field).not.toBeFocused();
      for (const name of ['Today', 'Tomorrow', 'Next week', 'Clear'])
        await expect(dialog.getByRole('option', { name })).toBeInViewport({ ratio: 1 });
      await expect(dialog.locator('.dp-heading')).toBeInViewport({ ratio: 1 });
      await expect(box).toBeInViewport({ ratio: 1 });
      await expect(icon).toHaveCount(0);
      await page.keyboard.press('Tab'); // a hardware keyboard's way into the field
      await expect(field).toBeFocused();

      await keyboard(true); // the field focused, iOS raises its keyboard
      await expect(page.locator('html')).toHaveAttribute('data-keyboard', ''); // `keyboard.ts` heard it
      await expect(dialog.locator('.dp')).toBeHidden();
      const above = (page.viewportSize()?.height ?? 0) - keyboardHeight;
      for (const shown of [
        ...['Today', 'Tomorrow', 'Next week', 'Clear'].map((name) => dialog.getByRole('option', { name })),
        box,
        icon,
      ]) {
        await expect(shown).toBeInViewport({ ratio: 1 });
        expect(Math.round((await shown.boundingBox())!.y + (await shown.boundingBox())!.height)).toBeLessThanOrEqual(
          above,
        );
      }
      await page.keyboard.type('fri');
      await expect(dialog.getByRole('option').first()).toHaveText(/Fri 2 Oct/);

      await icon.tap();
      await expect(field).not.toBeFocused();
      await expect(dialog).toBeFocused(); // the field gave the focus to the sheet: iOS lowers its keyboard
      await keyboard(false);
      await expect(page.locator('html')).not.toHaveAttribute('data-keyboard');
      await expect(dialog.locator('.dp')).toBeVisible();
      await expect(dialog.locator('.dp-heading')).toHaveText('October 2026'); // the typed date's month
      await expect(day(page, '2026-10-02')).toHaveClass(/suggested/);
      await expect(field).toHaveValue('fri'); // what was typed stays
      await expect(icon).toHaveCount(0);

      await page.keyboard.press('Escape'); // with the sheet focused, Esc still closes it
      await expect(dialog).toHaveCount(0);
      await expect(taskPane(page)).toBeVisible(); // [CMD-28] the picker alone: the task's screen under it stays
      expect((await storedTask(page, 'Service the water purifier'))?.do).toBe('2026-09-30');
    });

    test('@phone [UI-121] a tapped time box shows whole above the keyboard, the calendar aside, however far iOS scrolled to it', async ({
      app: page,
    }) => {
      const dialog = await doDatePicker(page);
      const box = dialog.getByRole('textbox', { name: 'Time' });
      await expect(dialog.locator('.dp')).toBeVisible();
      await box.tap();
      await expect(box).toBeFocused();
      // iOS raises its keyboard and, the box at the page's bottom, scrolls what is shown down by the keyboard's whole
      // height: nothing of the layout viewport lies under the keyboard, yet it is up
      const scrolled = (keyboard: number) => {
        const vv = window.visualViewport!;
        const height = window.innerHeight - keyboard;
        Object.defineProperty(vv, 'height', { value: height, configurable: true });
        Object.defineProperty(vv, 'offsetTop', { value: keyboard, configurable: true });
        vv.dispatchEvent(new Event('resize'));
        vv.dispatchEvent(new Event('scroll'));
        return { top: keyboard, bottom: keyboard + height };
      };
      const shown = await page.evaluate(scrolled, keyboardHeight);
      await expect(page.locator('html')).toHaveAttribute('data-keyboard', ''); // `keyboard.ts` heard it
      await expect(dialog.locator('.dp')).toBeHidden();
      await expect(box).toBeFocused();
      const at = (await box.boundingBox())!;
      expect(Math.round(at.y)).toBeGreaterThanOrEqual(shown.top);
      expect(Math.round(at.y + at.height)).toBeLessThanOrEqual(shown.bottom);
    });

    test('@phone [UI-121] [UI-87] Back closes a date picker opened with its sheet focused', async ({ app: page }) => {
      const dialog = await doDatePicker(page);
      await expect(dialog).toBeFocused();
      await page.goBack();
      await expect(dialog).toHaveCount(0);
      await expect(taskPane(page)).toBeVisible(); // the task's screen it opened from
    });

    test('@phone [UI-121] [CMD-57] a day tapped while the time box isn’t a time shows the problem without focusing the box: no keyboard, the calendar kept', async ({
      app: page,
    }) => {
      const dialog = await doDatePicker(page);
      const box = dialog.getByRole('textbox', { name: 'Time' });
      await box.tap();
      await page.keyboard.type('later');
      await day(page, '2026-10-01').tap();
      await expect(dialog.getByText('Not a time: try 9, 17:30 or 5pm')).toBeVisible(); // the pick waits, saying why
      await expect(box).not.toBeFocused(); // the focus isn't moved into the box: iOS would raise its keyboard over the calendar
      await expect(dialog.locator('.dp')).toBeVisible();
      await box.tap();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('9pm');
      await day(page, '2026-10-01').tap(); // the time fixed, the day tapped again
      await expect(dialog).toHaveCount(0);
      await expect.poll(async () => (await storedTask(page, 'Service the water purifier'))?.do).toBe('2026-10-01');
      expect((await storedTask(page, 'Service the water purifier'))?.times.do).toBe('21:00');
    });
  });

  test('[UI-47] [CMD-28] Esc closes the picker from the calendar and from the time box, writing nothing', async ({
    keyboardOnly: page,
  }) => {
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => activeTitle(page)).toMatch(/^[^…]+$/);
    const title = String(await activeTitle(page));
    const before = await storedTask(page, title);
    for (const tabs of [1, 2]) {
      // 1: a day of the calendar; 2: the time box
      await page.keyboard.press('d');
      await pickerOpen(page, 'Do date');
      for (let i = 0; i < tabs; i++) await page.keyboard.press('Tab');
      if (tabs === 2) await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Time' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    expect(await storedTask(page, title)).toEqual(before);
  });

  test('[UI-47] the calendar starts on the current date, and clicking a day picks it', async ({ app: page }) => {
    await openViewByKey(page, 3); // Upcoming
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
    await sundayWeekPicker(page);
    await expect(page.getByRole('dialog').locator('.dp-weekday').first()).toHaveText('Sun');
  });

  test('[UI-47] [DATA-27] a week start changed on another device moves the open calendar’s first day (R-11)', async ({
    app: page,
  }) => {
    await sundayWeekPicker(page); // the week start writes the setting's row
    const first = page.getByRole('dialog').locator('.dp-weekday').first();
    await expect(first).toHaveText('Sun');
    await syncedChange(page, { setting: 'week_start', values: { value: '6' } }); // Saturday, from elsewhere
    await expect(first).toHaveText('Sat');
  });

  test('[UI-47] [CMD-21] Next week is the first day of next week by the week start (ADR 072)', async ({
    app: page,
  }) => {
    await sundayWeekPicker(page); // fixture date Sun 27 Sep 2026: next week starts Sun 4 Oct, not Mon 28 Sep
    await page
      .getByRole('dialog')
      .getByRole('option', { name: /^Next week/ })
      .click();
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
