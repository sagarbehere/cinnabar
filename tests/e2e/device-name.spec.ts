import { expect, test } from './support/fixtures';
import { queueIdle } from './support/queue';
import { palette } from './support/entry';
import { mod } from './support/keys';
import { syncedChange } from './support/device';
import { row, taskPane } from './support/rows';
import { settings } from './support/landmarks';
import { openSettings } from './support/screens';

test.describe('this device’s name', () => {
  test('[CMD-48] [UI-22] [DATA-09] renamed from the palette, by keyboard alone: a refused name says why, Esc puts the name back, and the new name signs later changes', async ({
    keyboardOnly: page,
  }) => {
    const screen = settings(page);
    const field = screen.getByRole('textbox', { name: 'This device’s name' });

    await palette(page, 'Rename this device');
    await expect(
      page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'General' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(field).toBeFocused();
    const platform = await field.inputValue(); // [DATA-09] not named yet: the platform's name
    expect(['Mac', 'iPhone', 'iPad', 'Windows', 'Android', 'Linux', 'Browser']).toContain(platform);
    expect(await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([
      0,
      platform.length,
    ]);

    await page.keyboard.type('Repair');
    await page.keyboard.press('Enter');
    await expect(screen.getByRole('alert')).toHaveText('“Repair” is kept for the app’s own changes.');
    await page.keyboard.press('Escape'); // puts the name back; Settings stays open
    await expect(field).toHaveValue(platform);
    await expect(screen.getByRole('alert')).toHaveCount(0);
    await expect(screen).toBeVisible();

    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type('  Studio  ');
    await page.keyboard.press('Enter');
    await expect(field).toHaveValue('Studio');
    await page.keyboard.press('Escape'); // nothing to put back: Settings closes
    await expect(screen).toBeHidden();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter'); // the row editor, its title selected ([UI-69])
    const title = page.getByRole('tree').getByRole('combobox', { name: 'Title' });
    await expect(title).toBeFocused(); // typed once it shows, as a person does: a burst typed while it opens is B-95's
    await page.keyboard.type('Renamed here');
    await page.keyboard.press('Enter');
    await expect(title).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(taskPane(page).locator('.footer')).toHaveText(/updated by Studio/);
  });

  test('[DATA-09] [UI-05] a change from another device is signed by that device, and the footer names it (ADR 120)', async ({
    app: page,
  }) => {
    await syncedChange(page, { title: 'Pay property tax', values: { notes: 'from the phone' } });
    await row(page, 'Pay property tax').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page).locator('.footer')).toHaveText(/updated by other-device/);
  });

  test('[DATA-09] the name is kept on this device and read when the app starts', async ({ app: page, browserName }) => {
    test.skip(
      browserName === 'webkit',
      'Playwright’s WebKit gives the page no lasting storage (the “can’t store data permanently” banner), so a reload starts a new account',
    );
    const field = settings(page).getByRole('textbox', { name: 'This device’s name' });
    await openSettings(page, 'key');
    await field.fill('Studio');
    await field.press('Enter');
    await expect(field).toHaveValue('Studio');
    await queueIdle(page); // the rename's job, its write to this device's storage done: the field shows the name before it is kept (FLAKY in the full run of 014ac68)
    await page.reload();
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await openSettings(page, 'key');
    await expect(field).toHaveValue('Studio');
  });
});
