import { expect, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { syncedChange } from './support/device';
import { row, taskPane } from './support/rows';

test.describe('this device’s name', () => {
  test('[CMD-48] [UI-22] [DATA-09] renamed from the palette, by keyboard alone: a refused name says why, Esc puts the name back, and the new name signs later changes', async ({ keyboardOnly: page }) => {
    const settings = page.getByRole('region', { name: 'Settings' });
    const field = settings.getByRole('textbox', { name: 'This device’s name' });

    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page, 'Command palette');
    await page.keyboard.type('Rename this device');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'General' })).toHaveAttribute('aria-current', 'page');
    await expect(field).toBeFocused();
    const platform = await field.inputValue(); // [DATA-09] not named yet: the platform's name
    expect(['Mac', 'iPhone', 'iPad', 'Windows', 'Android', 'Linux', 'Browser']).toContain(platform);
    expect(await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, platform.length]);

    await page.keyboard.type('Repair');
    await page.keyboard.press('Enter');
    await expect(settings.getByRole('alert')).toHaveText('“Repair” is kept for the app’s own changes.');
    await page.keyboard.press('Escape'); // puts the name back; Settings stays open
    await expect(field).toHaveValue(platform);
    await expect(settings.getByRole('alert')).toHaveCount(0);
    await expect(settings).toBeVisible();

    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type('  Studio  ');
    await page.keyboard.press('Enter');
    await expect(field).toHaveValue('Studio');
    await page.keyboard.press('Escape'); // nothing to put back: Settings closes
    await expect(settings).toBeHidden();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter'); // the row editor, its title selected ([UI-69])
    await page.keyboard.type('Renamed here');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect(taskPane(page).locator('.footer')).toHaveText(/updated by Studio/);
  });

  test('[DATA-09] [UI-05] a change from another device is signed by that device, and the footer names it (ADR 120)', async ({ app: page }) => {
    await syncedChange(page, { title: 'Pay property tax', values: { notes: 'from the phone' } });
    await row(page, 'Pay property tax').click();
    await page.keyboard.press('Space');
    await expect(taskPane(page).locator('.footer')).toHaveText(/updated by other-device/);
  });

  test('[DATA-09] the name is kept on this device and read when the app starts', async ({ app: page, browserName }) => {
    test.skip(browserName === 'webkit', 'Playwright’s WebKit gives the page no lasting storage (the “can’t store data permanently” banner), so a reload starts a new account');
    const field = page.getByRole('region', { name: 'Settings' }).getByRole('textbox', { name: 'This device’s name' });
    await page.keyboard.press(`${mod}+,`);
    await field.fill('Studio');
    await field.press('Enter');
    await expect(field).toHaveValue('Studio');
    await page.reload();
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await page.keyboard.press(`${mod}+,`);
    await expect(field).toHaveValue('Studio');
  });
});
