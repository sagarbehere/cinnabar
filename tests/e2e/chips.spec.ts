// [PROP-13] [PROP-14] [UI-21] A view shows the default chips or its own (ADR 100).
import { syncedChange } from './support/device';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row } from './support/rows';

const chipTexts = (page: Parameters<typeof row>[0], title: string) => row(page, title).locator('.chip').allTextContents();

test.describe('row chips', () => {
  test('[PROP-13] a property made a default chip on another device shows at once in a new view, on the default chips', async ({ app: page }) => {
    // A new view (it used to copy the default chips when created, so a property marked later never showed).
    await page.getByRole('button', { name: 'New view' }).click();
    const editor = page.getByRole('form', { name: 'New view' });
    await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
    await page.keyboard.type('Sync work');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('#sync');
    await page.keyboard.press(`${mod}+Enter`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sync work');
    await expect.poll(() => chipTexts(page, 'Raw SQL')).toContain('P1');
    expect(await chipTexts(page, 'Raw SQL')).not.toContain('high');
    await syncedChange(page, { property: 'energy', values: { show_as_chip: 1 } });
    await expect.poll(() => chipTexts(page, 'Raw SQL')).toContain('high');
  });

  test('[UI-21] [PROP-14] by keyboard: choose the view’s own chips, add one, move it, remove one; the rows follow', async ({ app: page }) => {
    await page.getByRole('button', { name: /^Today/ }).click();
    await page.getByRole('button', { name: 'View options' }).click();
    const editor = page.getByRole('form', { name: 'Edit view' });
    const chips = editor.getByRole('region', { name: 'Show on each row' });

    await chips.getByRole('radio', { name: 'Default chips' }).focus();
    await page.keyboard.press('ArrowDown'); // the radio group: "Chosen for this view"
    await expect(chips.getByRole('radio', { name: 'Chosen for this view' })).toBeChecked();
    const pills = chips.getByRole('listitem');
    await expect(pills).toHaveText(['Priority', 'Estimate']); // it starts from the default chips

    await chips.getByRole('button', { name: '+ Add' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('ener');
    await page.keyboard.press('Enter');
    await expect(pills).toHaveText(['Priority', 'Estimate', 'Energy']);

    await chips.getByRole('listitem', { name: 'Energy' }).focus();
    await page.keyboard.press('Alt+ArrowLeft');
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(pills).toHaveText(['Energy', 'Priority', 'Estimate']);
    await expect(chips.getByRole('listitem', { name: 'Energy' })).toBeFocused();
    await chips.getByRole('listitem', { name: 'Estimate' }).focus();
    await page.keyboard.press('Backspace');
    await expect(pills).toHaveText(['Energy', 'Priority']);

    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toBeHidden();
    await expect.poll(() => chipTexts(page, 'Raw SQL')).toEqual(expect.arrayContaining(['high', 'P1']));
    const texts = await chipTexts(page, 'Raw SQL');
    expect(texts.indexOf('high')).toBeLessThan(texts.indexOf('P1'));
    expect(texts).not.toContain('1h');
  });
});
