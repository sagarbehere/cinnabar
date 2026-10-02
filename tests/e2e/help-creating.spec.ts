// [UI-71] Help → Creating tasks (ADR 041): the first page of Help.
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';

test('[UI-71] [UI-60] Help opens on Creating tasks at first, then on the page last shown', async ({ app: page }) => {
  const sidebar = page.getByRole('complementary', { name: 'Views' });
  const help = page.getByRole('region', { name: 'Help', exact: true });
  await sidebar.getByRole('button', { name: 'Help' }).click();
  await expect(help.getByRole('heading', { level: 1 })).toHaveText('Creating tasks');
  await expect(help.getByRole('navigation', { name: 'Help pages' }).getByRole('button')).toHaveText(['Creating tasks', 'Filter syntax', 'Keyboard shortcuts']);

  const content = help.getByLabel('Creating tasks', { exact: true });
  // The example is read live, as the entry row reads it: tinted parts and today's dates (the fixture's today is Sun 27 Sep).
  await expect(content.locator('.tint')).toHaveText(['#calls', 'tomorrow', 'due next fri']);
  await expect(content.locator('.demo-summary')).toContainText('Creates “Call mum about the insurance” · Do Mon 28 Sep · Due ');
  await expect(content.locator('h3')).toHaveText(['Quick entry', 'In a view', 'Values', 'Editing in the row']);
  await expect(content.locator('.vrow .kind')).toHaveText(['Date', 'Duration', 'Number', 'Select, multi-select', 'Text', 'Yes/no', 'Tag']);
  await expect(content.locator('kbd').first()).toHaveText('Enter');

  // Another page, closed and opened again: Help comes back on it.
  await help.getByRole('button', { name: 'Filter syntax' }).click();
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await sidebar.getByRole('button', { name: 'Help' }).click();
  await expect(help.getByRole('heading', { level: 1 })).toHaveText('Filter syntax');
});

test('[UI-71] ⌘K "Help" opens it too', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.type('Help');
  await page.getByRole('option', { name: /^Help/ }).first().click();
  await expect(page.getByRole('region', { name: 'Help', exact: true }).getByRole('heading', { level: 1 })).toHaveText('Creating tasks');
});
