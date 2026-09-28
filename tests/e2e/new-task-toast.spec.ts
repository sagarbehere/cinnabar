import { entryOpen, expect, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

test('[CMD-30] the toast for a new task names it, and its Undo removes that task', async ({ app: page }) => {
  const toast = page.getByRole('status');
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type('Buy milk');
  await page.keyboard.press('Enter');
  await expect(toast).toContainText('New task “Buy milk”');
  await expect(toast).toContainText('Undo');

  await entryOpen(page);
  await page.keyboard.press('Tab');
  await page.keyboard.type('Oat milk');
  await page.keyboard.press('Enter');
  await expect(toast).toContainText('New subtask “Oat milk”');

  await entryOpen(page);
  await page.keyboard.press('Escape');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('treeitem').filter({ hasText: 'Oat milk' })).toHaveCount(0);
  await expect(page.getByRole('treeitem').filter({ hasText: 'Buy milk' })).toHaveCount(1);
});

test('[CMD-27] Enter, Tab, a title and Enter typed without pausing still make a subtask', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type('Buy milk');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab'); // before the list has caught up with the first task
  await page.keyboard.type('Oat milk');
  await page.keyboard.press('Enter');
  const oat = page.getByRole('treeitem').filter({ hasText: 'Oat milk' });
  await expect(oat).toHaveAttribute('aria-level', '2');
  await expect(page.getByRole('treeitem').filter({ hasText: 'Buy milk' })).toHaveAttribute('aria-expanded', 'true'); // it has a subtask
});
