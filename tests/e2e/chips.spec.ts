// [PROP-13] [PROP-14] [UI-21] A view shows the default chips or its own (ADR 100).
import { syncedChange } from './support/device';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row } from './support/rows';
import { screenTitle, sidebar, viewEditor, editViewByMenu } from './support/landmarks';

const chipTexts = (page: Parameters<typeof row>[0], title: string) => row(page, title).locator('.chip').allTextContents();

test.describe('row chips', () => {
  test('[PROP-13] a property made a default chip on another device shows at once in a new view, on the default chips', async ({ app: page }) => {
    // A new view (it used to copy the default chips when created, so a property marked later never showed).
    await page.getByRole('button', { name: 'New view' }).click();
    const editor = viewEditor(page, 'new');
    await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
    await page.keyboard.type('Sync work');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('#sync');
    await page.keyboard.press(`${mod}+Enter`);
    await expect(screenTitle(page)).toHaveText('Sync work');
    await expect.poll(() => chipTexts(page, 'Raw SQL')).toContain('P1');
    expect(await chipTexts(page, 'Raw SQL')).not.toContain('high');
    await syncedChange(page, { property: 'energy', values: { show_as_chip: 1 } });
    await expect.poll(() => chipTexts(page, 'Raw SQL')).toContain('high');
  });

  test('[UI-50] [UI-21] B-107: a click outside the chips’ + Add popover only closes it: the radio under the click stays as it was', async ({ app: page }) => {
    await page.getByRole('button', { name: /^Today/ }).click();
    await editViewByMenu(page);
    const chips = viewEditor(page).getByRole('region', { name: 'Show on each row' });
    await chips.getByRole('radio', { name: 'Chosen for this view' }).click();
    const radio = await chips.getByRole('radio', { name: 'Default chips' }).boundingBox();
    if (!radio) throw new Error('the Default chips radio isn’t on screen');
    await chips.getByRole('button', { name: '+ Add' }).click();
    const popover = page.getByRole('combobox', { name: 'Add a chip' });
    await expect(popover).toBeVisible();
    await page.mouse.click(radio.x + radio.width / 2, radio.y + radio.height / 2);
    await expect(popover).toBeHidden();
    await expect(chips.getByRole('radio', { name: 'Chosen for this view' })).toBeChecked();
  });

  test('[UI-21] [PROP-14] by keyboard: choose the view’s own chips, add one, move it, remove one; the rows follow', async ({ app: page }) => {
    await page.getByRole('button', { name: /^Today/ }).click();
    await editViewByMenu(page);
    const editor = viewEditor(page);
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

    await expect(chips.getByRole('button', { name: 'Move Energy earlier' })).toBeHidden(); // a finger's way only (B-93)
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

  test('@phone [UI-21] B-93: under a finger, which has no drag nor ⌥← ⌥→, a chip moves by its arrows', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Views', exact: true }).tap();
    await sidebar(page).getByRole('button', { name: 'New view' }).tap();
    const chips = page.getByRole('region', { name: 'Show on each row' });
    await chips.getByRole('radio', { name: 'Chosen for this view' }).tap();
    const pills = chips.getByRole('listitem');
    await expect(pills).toHaveText(['Priority', 'Estimate']);
    await expect(chips.getByRole('button', { name: 'Move Priority earlier' })).toBeDisabled(); // the first goes no earlier
    await chips.getByRole('button', { name: 'Move Estimate earlier' }).tap();
    await expect(pills).toHaveText(['Estimate', 'Priority']);
    await chips.getByRole('button', { name: 'Move Estimate later' }).tap();
    await expect(pills).toHaveText(['Priority', 'Estimate']);
  });
});
