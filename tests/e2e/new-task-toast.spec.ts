import { entryOpen, expect, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

test('[CMD-30] the toast for a new task names it, and its Undo removes that task', async ({ app: page }) => {
  const toast = page.getByRole('status');
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type('Buy milk');
  await page.keyboard.press('Shift+Enter');
  await expect(toast).toContainText('New task “Buy milk”');
  await expect(toast).toContainText('Undo');

  await entryOpen(page);
  await page.keyboard.press('Tab');
  await page.keyboard.type('Oat milk');
  await page.keyboard.press('Enter');
  await expect(toast).toContainText('New subtask “Oat milk”');

  await expect(page.locator('.entry-input')).toHaveCount(0);
  await toast.getByRole('button', { name: 'Undo' }).click();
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
  await expect(page.locator('.entry-input')).toHaveCount(0);
  await expect(tasks).toHaveCount(before + 1);
});

test('[CMD-27] ⇧Enter keeps adding; Enter on the last one finishes without an empty row left over', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  for (const t of ['Bread', 'Eggs']) {
    await page.keyboard.type(t);
    await page.keyboard.press('Shift+Enter');
    await entryOpen(page);
  }
  await page.keyboard.type('Butter');
  await page.keyboard.press('Enter');
  await expect(page.locator('.entry-input')).toHaveCount(0);
  for (const t of ['Bread', 'Eggs', 'Butter']) await expect(page.getByRole('treeitem').filter({ hasText: t })).toHaveCount(1);
});
