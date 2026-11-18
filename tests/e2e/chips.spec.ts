// [PROP-13] [PROP-14] [UI-21] A view shows the default chips or its own (ADR 100).
import { syncedChange } from './support/device';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { screenTitle, settings, sidebar, viewEditor, editViewByMenu, viewsBack } from './support/landmarks';

const chipTexts = (page: Parameters<typeof row>[0], title: string) => row(page, title).locator('.chip').allTextContents();

test.describe('row chips', () => {
  test('[PROP-13] [UI-08] ADR 190: a task with notes shows the notes chip, on by default; Settings → Properties’ Notes “chip” turns it off', async ({ app: page }) => {
    const hasNotes = row(page, 'Send invoice').getByRole('img', { name: 'Has notes' });
    await expect(hasNotes).toHaveCount(0);
    await row(page, 'Send invoice').dblclick();
    const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
    await notes.click();
    await notes.fill('Attach the timesheet');
    await row(page, 'Call electrician about the inverter').click(); // the notes are saved as the focus leaves
    await expect(hasNotes).toBeVisible();
    await page.keyboard.press(`${mod}+,`);
    const screen = settings(page);
    await screen.getByRole('button', { name: 'Properties' }).click();
    await screen.getByRole('navigation', { name: 'Properties' }).getByRole('button', { name: /^Notes/ }).click(); // ADR 206: its panel
    await screen.getByRole('checkbox', { name: 'Notes: show as a chip by default' }).click(); // moves once written (`takeCheckboxTap`)
    await expect(screen.getByRole('checkbox', { name: 'Notes: show as a chip by default' })).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(row(page, 'Send invoice')).toBeVisible();
    await expect(hasNotes).toHaveCount(0);
  });

  test('[UI-103] [PROP-13] ADR 204: a task given a repeat shows ↻, named by its repeat; Settings → Properties’ Repeats “chip” turns it off', async ({ app: page }) => {
    const task = 'Call electrician about the inverter';
    const shown = row(page, task).getByRole('img', { name: 'Repeats every Mon' });
    await page.keyboard.press(`${mod}+7`); // All tasks: the task stays in view as its date moves
    await row(page, task).click();
    await expect(shown).toHaveCount(0);
    await page.keyboard.press('r');
    await page.keyboard.type('every mon');
    await page.keyboard.press('Enter');
    await expect(shown).toBeVisible();
    await page.keyboard.press(`${mod}+,`);
    const screen = settings(page);
    await screen.getByRole('button', { name: 'Properties' }).click();
    await screen.getByRole('navigation', { name: 'Properties' }).getByRole('button', { name: /^Repeats/ }).click(); // ADR 206: its panel
    await screen.getByRole('checkbox', { name: 'Repeats: show as a chip by default' }).click(); // moves once written (`takeCheckboxTap`)
    await expect(screen.getByRole('checkbox', { name: 'Repeats: show as a chip by default' })).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(row(page, task)).toBeVisible();
    await expect(shown).toHaveCount(0);
  });

  test('[PROP-13] [UI-08] ADR 201: the dates are chips you choose; by keyboard, Do date’s “chip” on and Due date’s off, and the rows follow', async ({ app: page }) => {
    const texts = () => chipTexts(page, 'Pay property tax'); // due 30 Sep
    await expect.poll(texts).toEqual(expect.arrayContaining([expect.stringMatching(/^Due /)]));
    expect(await texts()).not.toEqual(expect.arrayContaining([expect.stringMatching(/^Do /)])); // Do is off by default
    await page.keyboard.press(`${mod}+,`);
    const screen = settings(page);
    await screen.getByRole('button', { name: 'Properties' }).click();
    const list = screen.getByRole('navigation', { name: 'Properties' });
    await list.getByRole('button', { name: /^Do date/ }).focus(); // ADR 206: by keyboard, the row, then its panel's box
    await page.keyboard.press('Enter');
    await screen.getByRole('checkbox', { name: 'Do date: show as a chip by default' }).focus();
    await page.keyboard.press('Space');
    await list.getByRole('button', { name: /^Due date/ }).focus();
    await page.keyboard.press('Enter');
    await screen.getByRole('checkbox', { name: 'Due date: show as a chip by default' }).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('Escape');
    await expect.poll(texts).toEqual(expect.arrayContaining([expect.stringMatching(/^Do /)]));
    expect(await texts()).not.toEqual(expect.arrayContaining([expect.stringMatching(/^Due /)]));
  });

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
    await expect(pills).toHaveText(['Notes', 'Repeats', 'Priority', 'Estimate', 'Due date', 'Deadline']); // it starts from the default chips, Notes and Repeats first (ADR 190, ADR 204), the dates last (ADR 201)

    await chips.getByRole('button', { name: '+ Add' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('ener');
    await page.keyboard.press('Enter');
    await expect(pills).toHaveText(['Notes', 'Repeats', 'Priority', 'Estimate', 'Due date', 'Deadline', 'Energy']);

    await expect(chips.getByRole('button', { name: 'Move Energy earlier' })).toBeHidden(); // a finger's way only (B-93)
    await chips.getByRole('listitem', { name: 'Energy' }).focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('Alt+ArrowLeft');
    await expect(pills).toHaveText(['Notes', 'Repeats', 'Energy', 'Priority', 'Estimate', 'Due date', 'Deadline']);
    await expect(chips.getByRole('listitem', { name: 'Energy' })).toBeFocused();
    await chips.getByRole('listitem', { name: 'Estimate' }).focus();
    await page.keyboard.press('Backspace');
    await expect(pills).toHaveText(['Notes', 'Repeats', 'Energy', 'Priority', 'Due date', 'Deadline']);

    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toBeHidden();
    await expect.poll(() => chipTexts(page, 'Raw SQL')).toEqual(expect.arrayContaining(['high', 'P1']));
    const texts = await chipTexts(page, 'Raw SQL');
    expect(texts.indexOf('high')).toBeLessThan(texts.indexOf('P1'));
    expect(texts).not.toContain('1h');
  });

  test('@phone [UI-21] B-93: under a finger, which has no drag nor ⌥← ⌥→, a chip moves by its arrows', async ({ app: page }) => {
    await viewsBack(page).tap();
    await sidebar(page).getByRole('button', { name: 'New view' }).tap();
    const chips = page.getByRole('region', { name: 'Show on each row' });
    await chips.getByRole('radio', { name: 'Chosen for this view' }).tap();
    const pills = chips.getByRole('listitem');
    await expect(pills).toHaveText(['Notes', 'Repeats', 'Priority', 'Estimate', 'Due date', 'Deadline']);
    await expect(chips.getByRole('button', { name: 'Move Notes earlier' })).toBeDisabled(); // the first goes no earlier
    await chips.getByRole('button', { name: 'Move Estimate earlier' }).tap();
    await expect(pills).toHaveText(['Notes', 'Repeats', 'Estimate', 'Priority', 'Due date', 'Deadline']);
    await chips.getByRole('button', { name: 'Move Estimate later' }).tap();
    await expect(pills).toHaveText(['Notes', 'Repeats', 'Priority', 'Estimate', 'Due date', 'Deadline']);
  });
});
