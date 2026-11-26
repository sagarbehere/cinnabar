import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { palette, pickerOpen } from './support/entry';
import { editViewByMenu, screenTitle, sidebar, toast, viewEditor } from './support/landmarks';
import { openViewByKey } from './support/screens';

test('[VIEW-01] [CMD-13] ADR 228: Change icon… from the palette, by keyboard: it opens on the view’s icon, typing narrows by name, Enter sets it in the sidebar; Undo puts it back', async ({
  app: page,
}) => {
  await openViewByKey(page, 2);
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

test('[UI-21] [VIEW-01] ADR 228: the view editor’s icon, beside the name, opens the same list; the choice is saved with the view', async ({
  app: page,
}) => {
  await openViewByKey(page, 2);
  await expect(screenTitle(page)).toHaveText('Today');
  await editViewByMenu(page);
  const editor = viewEditor(page);
  await editor.getByRole('button', { name: 'Change icon' }).click();
  await pickerOpen(page, 'Change icon');
  await page.keyboard.type('work');
  await page.keyboard.press('Enter');
  await expect(editor.getByRole('button', { name: 'Change icon' }).locator('[data-icon]')).toHaveAttribute(
    'data-icon',
    'briefcase',
  );
  const todayIcon = sidebar(page)
    .getByRole('button', { name: /^Today/ })
    .locator('.glyph [data-icon]');
  await expect(todayIcon).toHaveAttribute('data-icon', 'star'); // the draft's until saved
  await editor.getByRole('button', { name: 'Save view' }).click();
  await expect(editor).toBeHidden();
  await expect(todayIcon).toHaveAttribute('data-icon', 'briefcase');
});
