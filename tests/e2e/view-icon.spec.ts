import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { palette, pickerOpen } from './support/entry';
import { screenTitle, sidebar, toast } from './support/landmarks';

test('[VIEW-01] [CMD-13] ADR 228: Change icon… from the palette, by keyboard: it opens on the view’s icon, typing narrows by name, Enter sets it in the sidebar; Undo puts it back', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+2`);
  await expect(screenTitle(page)).toHaveText('Today');
  const todayIcon = sidebar(page)
    .getByRole('button', { name: /^Today/ })
    .locator('.glyph [data-icon]');
  await expect(todayIcon).toHaveAttribute('data-icon', 'star');
  await palette(page, 'Change icon');
  await pickerOpen(page, 'Change icon');
  const options = page.getByRole('option');
  await expect(options.filter({ hasText: 'Star' })).toHaveAttribute('data-highlighted', ''); // [CMD-13] Enter would keep it
  await expect(options.first().locator('[data-icon]')).toHaveAttribute('data-icon', 'inbox'); // each row draws its icon
  await page.keyboard.type('home');
  await expect(options).toHaveText(['Home']);
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Changed the icon of “Today”');
  await expect(todayIcon).toHaveAttribute('data-icon', 'home');
  await page.keyboard.press(`${mod}+z`);
  await expect(todayIcon).toHaveAttribute('data-icon', 'star');
});
