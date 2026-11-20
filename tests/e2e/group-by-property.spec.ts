import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { screenTitle, viewEditor, editViewByMenu } from './support/landmarks';

// ADR 212: Today grouped by Priority. The fixture's Today holds P1 and P2 tasks and tasks with no priority, none at
// P3 or P4 (Sun 27 Sep).
test.describe('a view grouped by a choice property', () => {
  test('[VIEW-18] [UI-21] [UI-43] grouped by Priority: a heading per option that has tasks, in option order, “No value” last', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+2`);
    await expect(screenTitle(page)).toHaveText('Today');
    await editViewByMenu(page);
    const editor = viewEditor(page);
    const groupBy = editor.getByRole('combobox', { name: 'Group by' });
    await expect(groupBy.getByRole('option')).toContainText(['None', 'Top-level task', 'Do date', 'Due date', 'Deadline', 'Priority', 'Energy']);
    await groupBy.selectOption({ label: 'Priority' });
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toBeHidden();
    await expect(page.locator('.heading')).toHaveText(['P1', 'P2', 'No value']);
  });
});
