// [VIEW-20] ADR 203: Today puts its tasks at a time today first, in a section of their own; the view editor turns it the other way.
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row } from './support/rows';
import { editViewByMenu, screenTitle, viewEditor } from './support/landmarks';
import { queueIdle } from './support/queue';

const sectionTitles = (page: Parameters<typeof row>[0]) => page.locator('[role=tree] [id$="-in-times"] .title').allTextContents();

test('[VIEW-20] [CMD-09] Today: tasks at a time today come first under “At a time”, earliest first; Latest first in the editor turns them; ⌥↓ moves none of them', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+2`);
  await expect(screenTitle(page)).toHaveText('Today');
  for (const typed of ['See the dentist today 14:00', 'Standup due today 09:30']) {
    await page.keyboard.press('n');
    await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await queueIdle(page);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('[role=tree] .heading').first()).toHaveText('At a time');
  await expect.poll(() => sectionTitles(page)).toEqual(['Standup', 'See the dentist']);

  await page.locator('#task-' + (await row(page, 'Standup').first().getAttribute('data-task')) + '-in-times').click();
  await expect(page.getByRole('treeitem', { selected: true })).toHaveCount(1);
  await page.keyboard.press('Alt+ArrowDown'); // not offered for a task at a time: nothing moves
  await queueIdle(page);
  expect(await sectionTitles(page)).toEqual(['Standup', 'See the dentist']);

  await editViewByMenu(page);
  const editor = viewEditor(page);
  await expect(editor.getByRole('checkbox', { name: 'Times first' })).toBeChecked(); // Today's seed
  await editor.getByRole('combobox', { name: 'Times first order' }).selectOption('desc'); // a native select, which the keyboard reaches by Tab
  await expect(editor.getByRole('combobox', { name: 'Times first order' })).toHaveValue('desc');
  await page.keyboard.press(`${mod}+Enter`);
  await expect(editor).toBeHidden();
  await expect.poll(() => sectionTitles(page)).toEqual(['See the dentist', 'Standup']);
});
