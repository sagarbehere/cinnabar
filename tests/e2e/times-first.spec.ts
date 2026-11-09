// [VIEW-20] ADR 203 (⌥↑ ⌥↓, indent and drops: core's and ui's unit tests): Today puts its tasks at a time today first, in a section of their own; the view editor turns it the other way.
import { expect, openApp, test } from './support/fixtures';
import { pastCountdown, WATCHED_LINGER } from './support/timing';
import { mod } from './support/keys';
import type { row } from './support/rows';
import { editViewByMenu, screenTitle, viewEditor } from './support/landmarks';
import { queueIdle } from './support/queue';

const sectionTitles = (page: Parameters<typeof row>[0]) => page.locator('[role=tree] [id$="-in-times"] .title').allTextContents();

test('[VIEW-20] [CMD-33] Today: tasks at a time today come first under “At a time”, earliest first; a task completed there lingers in place; Latest first in the editor', async ({ page }) => {
  await openApp(page, { linger: WATCHED_LINGER }); // R-311: a check made inside a linger runs on the watched one
  await page.keyboard.press(`${mod}+2`);
  await expect(screenTitle(page)).toHaveText('Today');
  for (const typed of ['See the dentist today 14:00', 'Standup due today 09:30', 'Lunch today 12:00']) {
    await page.keyboard.press('n');
    await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await queueIdle(page);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('[role=tree] .heading').first()).toHaveText('At a time');
  await expect.poll(() => sectionTitles(page)).toEqual(['Standup', 'Lunch', 'See the dentist']);

  // [CMD-33] [UI-17] review N3 of e5399a9: a task completed in the section stays there, in place, while it lingers
  await page.locator('[role=tree] [id$="-in-times"]', { hasText: 'Standup' }).getByRole('checkbox').click();
  await queueIdle(page); // the list laid out again after the completion, inside its linger
  expect(await sectionTitles(page)).toEqual(['Standup', 'Lunch', 'See the dentist']);
  await expect.poll(() => sectionTitles(page), { timeout: pastCountdown(WATCHED_LINGER) }).toEqual(['Lunch', 'See the dentist']); // gone once its linger ends

  await editViewByMenu(page);
  const editor = viewEditor(page);
  await expect(editor.getByRole('checkbox', { name: 'Times first' })).toBeChecked(); // Today's seed
  await editor.getByRole('combobox', { name: 'Times first order' }).selectOption('desc'); // a native select, which the keyboard reaches by Tab
  await expect(editor.getByRole('combobox', { name: 'Times first order' })).toHaveValue('desc');
  await page.keyboard.press(`${mod}+Enter`);
  await expect(editor).toBeHidden();
  await expect.poll(() => sectionTitles(page)).toEqual(['See the dentist', 'Lunch']);
});

test('[VIEW-20] [CMD-19] [CMD-22] review D3 of a5218e7: N and ⇧N on a task of the section make its next sibling and its subtask in the tree', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+2`);
  await expect(screenTitle(page)).toHaveText('Today');
  await page.keyboard.press('n');
  await page.keyboard.type('See the dentist today 14:00');
  await page.keyboard.press('Enter');
  await queueIdle(page);
  await page.keyboard.press('Escape');
  await page.locator('[role=tree] [id$="-in-times"]', { hasText: 'See the dentist' }).click();
  await page.keyboard.press('Shift+N');
  await page.keyboard.type('Bring the card');
  await page.keyboard.press('Enter');
  await queueIdle(page);
  await page.keyboard.press('Escape');
  // a subtask of it in the tree: drawn below the section, one level under the dentist's own row (its context there)
  const tree = page.locator('[role=tree] [role=treeitem]:not([id$="-in-times"])');
  await expect(tree.filter({ hasText: 'Bring the card' })).toHaveAttribute('aria-level', '2');
  await expect(tree.filter({ hasText: 'See the dentist' })).toHaveAttribute('aria-level', '1');
  await page.locator('[role=tree] [id$="-in-times"]', { hasText: 'See the dentist' }).click();
  await page.keyboard.press('n');
  await page.keyboard.type('Pay at the desk');
  await page.keyboard.press('Enter');
  await queueIdle(page);
  await expect(tree.filter({ hasText: 'Pay at the desk' })).toHaveAttribute('aria-level', '1'); // its next sibling, at the top level
});
