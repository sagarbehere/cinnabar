// [PROP-18] A saved view that refers to a deleted property ("needs repair", [PROP-12]) must not
// affect anything else: before this, the list stopped updating altogether.
import { APP, expect, test } from './support/fixtures';
import { entryOpen, filterBy, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { lingerMs } from './support/timing';


test('[PROP-18] with a view that needs repair, the list, counts and leaving a view keep working', async ({ page }) => {
  await page.goto(`${APP}&linger=${lingerMs(3000)}`);
  await expect(page.getByRole('treeitem').first()).toBeVisible();
  await page.getByRole('button', { name: 'New view' }).click();
  const editor = page.getByRole('form', { name: 'New view' });
  await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
  await page.keyboard.type('High energy');
  await editor.getByRole('tab', { name: 'Text' }).click();
  await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & energy = high');
  await page.keyboard.press(`${mod}+Enter`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('High energy');

  // Delete the property the view uses (Settings → Properties → Energy → Delete).
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Properties' }).click();
  await settings.getByRole('navigation', { name: 'Properties' }).getByRole('button', { name: /Energy/ }).click();
  const edit = settings.getByRole('region', { name: 'Edit property' });
  await edit.getByRole('button', { name: 'Delete…' }).click();
  await edit.getByRole('button', { name: 'Delete Energy' }).click();
  await page.keyboard.press('Escape'); // back to the list
  await expect(page.locator('[data-view-id] .repair')).toHaveCount(1); // [PROP-12] flagged
  // Opening it: the pill shows its problem, and it has no count, so the header counts its (empty)
  // list, with or without a quick filter ([UI-04]; ADR 098, R-12).
  const problem = 'Needs repair: Unknown field "energy".';
  await page.getByRole('complementary', { name: 'Views' }).locator('[title^="High energy"]').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('High energy');
  await expect(page.getByTitle(/^Filter:/)).toHaveText(problem);
  await expect(page.locator('header .subtitle')).toHaveText(/ · 0 tasks$/);
  await filterBy(page, 'zzzz');
  await expect(page.locator('header .subtitle')).toHaveText(/ · 0 tasks$/);
  await page.keyboard.press('Escape');
  // The editor opens on its text, the missing value as "?", says why, and won't save it; untouched, it leaves without asking.
  await page.getByRole('button', { name: 'View options' }).click();
  const fix = page.getByRole('form', { name: 'Edit view' });
  await expect(fix.getByRole('textbox', { name: 'Filter text' })).toHaveValue('open & energy = ?');
  await expect(fix.getByRole('alert').filter({ hasText: 'energy' })).toBeVisible();
  await expect(fix.getByRole('button', { name: 'Save view' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(fix).toHaveCount(0);
  // Settings → Views shows the same problem for it.
  await page.getByRole('button', { name: 'Settings' }).click();
  await settings.getByRole('button', { name: 'Views', exact: true }).click();
  await settings.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: /^High energy/ }).click();
  await expect(settings.getByRole('region', { name: 'View', exact: true })).toContainText(problem);
  await page.keyboard.press('Escape');

  await page.keyboard.press(`${mod}+4`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anytime');
  // The list still updates: a new task appears, and completing one removes it ([CMD-33]).
  await page.keyboard.press(`${mod}+n`);
  await entryOpen(page);
  await page.keyboard.type('Brand new task');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(row(page, 'Brand new task')).toBeVisible();
  await row(page, 'Brand new task').getByRole('checkbox').click();
  await expect(row(page, 'Brand new task')).toHaveCount(0);

  // Leaving the view still lingers, with the pane open, and no error.
  const task = row(page, 'Clean up photo library');
  await task.dblclick();
  const pane = taskPane(page);
  await pane.locator('.field', { hasText: 'Do date' }).getByRole('button').click();
  await pickerOpen(page, 'Do date');
  await page.getByRole('option', { name: /Tomorrow/ }).click();
  await expect(task).toContainText('→ Upcoming');
  await expect(pane).toBeVisible();
  await expect(page.getByText(/Unknown field/)).toHaveCount(0);
});
