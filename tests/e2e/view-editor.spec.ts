import { expect, test } from './support/fixtures';
import { taskPane } from './support/rows';
import { syncedChange } from './support/device';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';

test.describe('view editor', () => {
  test('[CMD-51] ⌘⏎ saves wherever the focus is while the editor is shown, after a click on plain text too', async ({ app: page }) => {
    const editor = page.getByRole('form', { name: 'Edit view' });
    await page.getByRole('button', { name: /^Upcoming/ }).click();
    await page.getByRole('button', { name: 'View options' }).click();
    await editor.getByRole('textbox', { name: 'View name' }).fill('Soon');
    await editor.getByText('Live preview').click(); // plain text: the focus goes to the page
    await expect(editor.getByRole('textbox', { name: 'View name' })).not.toBeFocused();
    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Soon');
  });

  test('[VIEW-16] the editor’s "Pin to sidebar" switch takes the view out of the sidebar on Save, and puts it back', async ({ app: page }) => {
    const sidebar = page.getByRole('complementary', { name: 'Views' });
    const editor = page.getByRole('form', { name: 'Edit view' });
    const pin = editor.getByRole('switch', { name: 'Pin to sidebar' });
    await sidebar.getByRole('button', { name: /^Upcoming/ }).click();
    await page.getByRole('button', { name: 'View options' }).click();
    await expect(pin).toBeChecked();
    await pin.click();
    await expect(pin).not.toBeChecked();
    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toHaveCount(0);
    await expect(sidebar.getByRole('button', { name: /^Upcoming/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'View options' }).click(); // Upcoming is still the open view
    await pin.click();
    await page.keyboard.press(`${mod}+Enter`);
    await expect(sidebar.getByRole('button', { name: /^Upcoming/ })).toBeVisible();
  });

  test('[UI-20] [UI-21] the view options button opens the editor; Builder and Text edit the same filter; saving applies it', async ({ app: page }) => {
    await page.getByRole('button', { name: /^Upcoming/ }).click();
    await page.getByRole('button', { name: 'View options' }).click();
    const editor = page.getByRole('form', { name: 'Edit view' });
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('textbox', { name: 'View name' })).toHaveValue('Upcoming');

    // Builder: one row per condition, the text shown underneath.
    const asText = editor.getByRole('region', { name: 'As text' });
    await expect(asText).toContainText('do > today');
    const fields = () => editor.getByRole('combobox', { name: 'Field' }).evaluateAll((els) => els.map((e) => (e as HTMLSelectElement).value));
    await expect.poll(fields).toEqual(expect.arrayContaining(['status', 'do_date']));

    // Sections: layout (board and calendar later), display, rules, preview.
    await expect(editor.getByRole('button', { name: 'Board · later' })).toBeDisabled();
    await expect(editor.getByRole('button', { name: 'Calendar · later' })).toBeDisabled();
    await expect(editor.getByRole('combobox', { name: 'Hierarchy' })).toBeVisible();
    // Custom properties are in the sort list by name (the key is what's stored).
    await editor.getByRole('button', { name: '+ Sort' }).click();
    await expect(editor.getByRole('combobox', { name: 'Sort 1' }).locator('option', { hasText: 'Waiting on' })).toHaveCount(1);
    await editor.getByRole('button', { name: 'Remove sort 1' }).click();
    await expect(editor.getByRole('combobox', { name: 'Completed subtasks' })).toHaveCount(0); // removed (ADR 023)
    await expect(editor.getByRole('region', { name: 'Live preview' })).toContainText(/\d+ tasks/);
    await expect(editor.getByRole('region', { name: 'Drop rules' })).toContainText('A task changed by these rules will match this view.'); // Upcoming's rule is explicit (do → tomorrow)

    // Text: add a condition; the Builder shows it as a new row.
    await editor.getByRole('tab', { name: 'Text' }).click();
    const text = editor.getByRole('textbox', { name: 'Filter text' });
    await text.fill('do > today & open & #work');
    await editor.getByRole('tab', { name: 'Builder' }).click();
    await expect(asText).toContainText('#work');
    await expect(editor.getByRole('textbox', { name: 'Value', exact: true }).last()).toHaveValue('work');

    // A bad value blocks saving and points at its row.
    await editor.getByRole('tab', { name: 'Text' }).click();
    await text.fill('do > today & priority >= P9');
    await expect(editor.getByRole('alert')).toContainText('P9');
    await expect(editor.getByRole('button', { name: 'Save view' })).toBeDisabled();
    await text.fill('do > today & open & #work');

    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Upcoming');
    await expect(page.getByTitle(/^Filter:.*#work/)).toBeVisible();
  });

  test('[UI-21] [SYNC-03] a change from another device while the editor is open updates its preview (ADR 099)', async ({ app: page }) => {
    await page.getByRole('button', { name: 'New view' }).click(); // no rules: nothing else re-reads the schema
    const editor = page.getByRole('form', { name: 'New view' });
    await editor.getByRole('tab', { name: 'Text' }).click();
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('#admin');
    const preview = editor.getByRole('region', { name: 'Live preview' });
    await expect(preview).toContainText('2 tasks');
    await syncedChange(page, { tag: 'admin', values: { isDeleted: 1 } }); // one of its two tasks loses it elsewhere
    await expect(preview).toContainText('1 task');
  });

  test('[UI-20] [UI-41] [FILT-19] no SQL tab; Show SQL reveals the compiled SQL; sql:"…" in the text mixes with relative dates', async ({ app: page }) => {
    await page.keyboard.press('/');
    const editor = page.getByRole('form', { name: 'Edit view' });
    const text = editor.getByRole('textbox', { name: 'Filter text' });
    await expect(text).toBeFocused(); // `/` opens the Text tab
    await expect(editor.getByRole('tab')).toHaveText(['Builder', 'Text']); // [UI-20] (ADR 034)

    // [UI-41] Show SQL: read-only, today's date filled in.
    await expect(editor.getByLabel('Compiled SQL')).toHaveCount(0);
    await editor.getByRole('button', { name: 'Show SQL' }).click();
    await expect(editor.getByLabel('Compiled SQL')).toContainText("\"do_date\" < '2026-09-28'"); // do <= today, today being 27 Sep
    await expect(editor.getByLabel('Compiled SQL')).not.toHaveAttribute('contenteditable', /./);

    // Raw SQL goes in the text, beside ordinary conditions; a bad fragment is refused ([FILT-18]).
    await text.fill('open & do <= today & sql:"nonsense_column = 1"');
    await expect(editor.getByRole('alert')).toBeVisible();
    await expect(editor.getByRole('button', { name: 'Save view' })).toBeDisabled();
    await text.fill('open & do <= today & sql:"length(title) > 20 AND do_date >= date(:today, \'-7 days\')"');
    await expect(editor.getByRole('alert')).toBeHidden();
    await expect(editor.getByLabel('Compiled SQL')).toContainText(`'${FIXTURE_TODAY}'`); // :today, filled in for reading

    // The Builder keeps the ordinary conditions editable, with the SQL as one "custom SQL" condition.
    await editor.getByRole('tab', { name: 'Builder' }).click();
    const builder = editor.getByRole('region', { name: 'Filter' });
    await expect(builder.getByText(/custom SQL: sql:"length\(title\) > 20/)).toBeVisible();
    await expect(builder.locator('select').filter({ hasText: 'Do date' }).first()).toBeVisible();

    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(page.getByTitle(/^Filter:/)).toHaveAttribute('title', /do ≤ today · sql:"length\(title\) > 20/);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    // Every match has a long title (dimmed parents are only context, [FILT-14]).
    for (const t of await page.locator('[role=treeitem]:not(.dimmed) .title').allInnerTexts()) expect(t.length, t).toBeGreaterThan(20);
  });

  test('[VIEW-05] [DROP-08] a new view: its rules are checked, and it lands in the sidebar', async ({ app: page }) => {
    await page.getByRole('button', { name: 'New view' }).click();
    const editor = page.getByRole('form', { name: 'New view' });
    await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
    await page.keyboard.type('Deep work');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & #deep');
    const rules = editor.getByRole('region', { name: 'Drop rules' });
    await expect(rules).toContainText('A task changed by these rules will match this view.');

    // A rule that contradicts the filter is a blocking warning.
    await rules.getByRole('button', { name: '+ Add rule' }).click();
    await rules.getByRole('combobox', { name: 'Rule field' }).selectOption('tags');
    await rules.getByRole('combobox', { name: 'Rule action' }).selectOption('clear');
    await expect(rules.getByRole('status')).toContainText('don’t make the task match');
    await expect(editor.getByRole('button', { name: 'Save view' })).toBeDisabled();
    await rules.getByRole('combobox', { name: 'Rule action' }).selectOption('add');
    await rules.getByRole('textbox', { name: 'Rule value' }).fill('deep');
    await expect(rules.getByRole('status')).toContainText('will match');

    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Deep work');
    await expect(page.getByRole('complementary', { name: 'Views' }).getByText('Deep work')).toBeVisible();
  });

  test('[DROP-08] a pinned task’s view: the inferred rule names the parent by title and fits its box', async ({ app: page }) => {
    await page.getByRole('treeitem').filter({ hasText: 'Send invoice' }).first().click({ button: 'right' });
    await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
    await pickerOpen(page, 'Pin as view');
    await page.keyboard.type('Pinned');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Send invoice');
    await page.getByRole('button', { name: 'View options' }).click();
    const rules = page.getByRole('form', { name: 'Edit view' }).getByRole('region', { name: 'Drop rules' });
    const pills = rules.locator('.rule').first().locator('.static'); // an inferred rule's values, shown, not edited
    await expect(pills).toHaveText(['Parent', 'set to', 'Send invoice']);
    await expect(rules.getByRole('status')).not.toContainText('nothing can be inferred');
    // A long value ends in "…" inside its box instead of running over the "inferred" tag.
    await expect(pills.last()).toHaveCSS('text-overflow', 'ellipsis');
    const [value, tag] = await Promise.all([pills.last().boundingBox(), rules.locator('.rule').first().locator('.tag').boundingBox()]);
    expect((value?.x ?? 0) + (value?.width ?? 0)).toBeLessThanOrEqual(tag?.x ?? 0);
  });

  test('[VIEW-05] pin a task as a view of its open tasks in a new sidebar group', async ({ app: page }) => {
    // Find the task with the palette (it selects it), then pin it.
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.type('Todo app');
    await page.keyboard.press('Enter');
    await expect(taskPane(page)).toBeVisible();
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.type('Pin as view');
    await page.keyboard.press('Enter');
    await pickerOpen(page, 'Pin as view');
    await page.keyboard.type('Projects');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Todo app');
    await expect(page.getByTitle(/^Filter:/)).toHaveAttribute('title', /^Filter: open · under:"Todo app"/); // only open tasks
    const nav = page.getByRole('complementary', { name: 'Views' });
    await expect(nav.getByText('Projects')).toBeVisible();
  });
});
