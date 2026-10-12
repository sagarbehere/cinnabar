import { expect, test } from './support/fixtures';
import { sqliteFunctions } from './support/device';
import { mod } from './support/keys';
import { row } from './support/rows';
import { SQL_FUNCTIONS } from '../../packages/filter/src/sql-functions';

test.describe('raw SQL in a filter (ADR 094)', () => {
  test('[FILT-11] SQL SQLite would refuse is refused in the editor, and changes made afterwards are saved', async ({ app: page }) => {
    await page.keyboard.press('/');
    const editor = page.getByRole('form');
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & sql:"title = 1 +"');
    await expect(editor.getByRole('alert')).toContainText('The SQL fragment ends too soon.');
    await expect(editor.getByRole('button', { name: 'Save view' })).toBeDisabled();
    await page.keyboard.press('Escape'); // cancels the editor
    await expect(editor).toBeHidden();
    await page.keyboard.press(`${mod}+n`);
    await page.keyboard.type('Saved after the SQL');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Saved after the SQL')).toBeVisible(); // before ADR 094 the database stopped taking writes here
  });

  test('[FILT-18] the app’s own SQLite has every function a fragment may call, with every number of arguments allowed', async ({ app: page }) => {
    const have = await sqliteFunctions(page);
    const missing = Object.entries(SQL_FUNCTIONS).flatMap(([name, fn]) => {
      const counts = Array.from({ length: Math.min(fn.max, fn.min + 3) - fn.min + 1 }, (_, i) => fn.min + i);
      return counts.filter((n) => !have.some((f) => f.name === name && (f.narg === n || f.narg < 0))).map((n) => `${name} with ${n}`);
    });
    expect(missing).toEqual([]);
  });
});
