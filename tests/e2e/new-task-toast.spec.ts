import { expect, test } from './support/fixtures';
import { taskPane } from './support/rows';
import { entryOpen, entryRow } from './support/entry';
import { mod } from './support/keys';
import { shownKeys } from './support/shown-keys';
import { toast } from './support/landmarks';

test('[CMD-30] the toast for a new task names it, and its Undo removes that task', async ({ app: page }) => {
  const shown = toast(page);
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type('Buy milk');
  await page.keyboard.press('Shift+Enter');
  await expect(shown).toContainText('New task “Buy milk”');
  await expect(shown).toContainText('Undo');

  await entryOpen(page);
  await page.keyboard.press('Tab');
  await page.keyboard.type('Oat milk');
  await page.keyboard.press('Enter');
  await expect(shown).toContainText('New subtask “Oat milk”');

  await expect(entryRow(page)).toHaveCount(0);
  await shown.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('treeitem').filter({ hasText: 'Oat milk' })).toHaveCount(0);
  await expect(page.getByRole('treeitem').filter({ hasText: 'Buy milk' })).toHaveCount(1);
});

test('[CMD-27] ⇧Enter, Tab, a title and Enter typed without pausing still make a subtask', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type('Buy milk');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Tab'); // before the list has caught up with the first task
  await page.keyboard.type('Oat milk');
  await page.keyboard.press('Enter');
  const oat = page.getByRole('treeitem').filter({ hasText: 'Oat milk' });
  await expect(oat).toHaveAttribute('aria-level', '2');
  await expect(page.getByRole('treeitem').filter({ hasText: 'Buy milk' })).toHaveAttribute('aria-expanded', 'true'); // it has a subtask
});

test('[CMD-27] Enter adds the task and finishes; a key pressed right after goes to the list', async ({ app: page }) => {
  const tasks = page.getByRole('treeitem');
  const before = await tasks.count();
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type('Buy milk');
  await page.keyboard.press('Enter');
  await page.keyboard.press('n'); // straight away: a new entry row, not an "n" typed into the old one
  const input = await entryOpen(page);
  await expect(input).toHaveValue('');
  await expect(tasks.filter({ hasText: 'Buy milk' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(entryRow(page)).toHaveCount(0);
  await expect(tasks).toHaveCount(before + 1);
});

test('[CMD-27] ⇧Enter keeps adding; Enter on the last one finishes without an empty row left over', async ({
  app: page,
}) => {
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  for (const t of ['Bread', 'Eggs']) {
    await page.keyboard.type(t);
    await page.keyboard.press('Shift+Enter');
    await entryOpen(page);
  }
  await page.keyboard.type('Butter');
  await page.keyboard.press('Enter');
  await expect(entryRow(page)).toHaveCount(0);
  for (const t of ['Bread', 'Eggs', 'Butter'])
    await expect(page.getByRole('treeitem').filter({ hasText: t })).toHaveCount(1);
});

test('[UI-52] the entry row shows "⏎ done · ⇧⏎ add another" once a title is typed, except in a narrow list', async ({
  app: page,
}) => {
  const hint = page.locator('.entry-hint');
  await page.keyboard.press(`${mod}+N`);
  const input = await entryOpen(page);
  await expect(hint).toHaveCount(0);
  await page.keyboard.type('Buy milk');
  await expect(hint).toBeVisible();
  const said = `${shownKeys('Enter')} done · ${shownKeys('Shift+Enter')} add another`; // ⏎ and ⇧⏎ on macOS (ADR 102, P3)
  await expect(hint).toHaveText(said);
  await expect(input).toHaveAccessibleDescription(said);
  await page.keyboard.press(`${mod}+A`);
  await page.keyboard.press('Backspace');
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('Escape');

  // A narrow list (a small window with the detail pane open) leaves the hint out.
  await page.setViewportSize({ width: 1100, height: 760 });
  // A click, then Space: at the bottom edge the first click scrolls the row into view, so a double-click would miss it
  await page.getByRole('treeitem').filter({ hasText: 'Send invoice' }).first().click();
  await page.keyboard.press('Space');
  await expect(taskPane(page)).toBeVisible();
  await page.getByRole('tree').focus();
  await page.keyboard.press(`${mod}+N`);
  const narrowInput = await entryOpen(page);
  await page.keyboard.type('Buy milk');
  await expect(narrowInput).toHaveValue('Buy milk');
  await expect(hint).toBeHidden();
});
