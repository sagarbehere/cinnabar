import { expect, test } from './support/fixtures';
import { row, taskPane } from './support/rows';
import { syncedChange } from './support/device';
import { palette, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { ruleCheck, screenTitle, sidebar, viewEditor, editViewByMenu, viewSubtitle } from './support/landmarks';
import { openView } from './support/screens';

test.describe('view editor', () => {
  test('[CMD-51] ⌘⏎ saves wherever the focus is while the editor is shown, after a click on plain text too', async ({
    app: page,
  }) => {
    const editor = viewEditor(page);
    await openView(page, 'Upcoming');
    await editViewByMenu(page);
    await editor.getByRole('textbox', { name: 'View name' }).fill('Soon');
    await editor.getByText('Live preview').click(); // plain text: the focus goes to the page
    await expect(editor.getByRole('textbox', { name: 'View name' })).not.toBeFocused();
    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toHaveCount(0);
    await expect(screenTitle(page)).toHaveText('Soon');
  });

  test('[VIEW-16] the editor’s "Pin to sidebar" switch takes the view out of the sidebar on Save, and puts it back', async ({
    app: page,
  }) => {
    const views = sidebar(page);
    const editor = viewEditor(page);
    const pin = editor.getByRole('switch', { name: 'Pin to sidebar' });
    await openView(page, 'Upcoming');
    await editViewByMenu(page);
    await expect(pin).toBeChecked();
    await pin.click();
    await expect(pin).not.toBeChecked();
    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toHaveCount(0);
    await expect(views.getByRole('button', { name: /^Upcoming/ })).toHaveCount(0);

    await editViewByMenu(page); // Upcoming is still the open view
    await pin.click();
    await page.keyboard.press(`${mod}+Enter`);
    await expect(views.getByRole('button', { name: /^Upcoming/ })).toBeVisible();
  });

  test('[VIEW-21] [UI-04] ADR 248: the header counts the tasks in Someday apart; the editor\'s "Count in sidebar" counts without them or with them', async ({
    app: page,
  }) => {
    const views = sidebar(page);
    const editor = viewEditor(page);
    const all = views.getByRole('button', { name: /^All tasks/ });
    await all.click();
    await expect(all.locator('.count')).toHaveCount(0); // off for All tasks by default
    await expect(viewSubtitle(page)).toHaveText(/ · \d+ tasks · 1 in Someday$/); // the fixture's one Someday task
    const rest = Number((await viewSubtitle(page).textContent())?.match(/ · (\d+) tasks · /)?.[1]);
    const choose = async (label: string) => {
      await editViewByMenu(page);
      const count = editor.getByRole('combobox', { name: 'Count in sidebar' });
      await count.focus();
      await count.selectOption({ label });
      await page.keyboard.press(`${mod}+Enter`);
      await expect(editor).toHaveCount(0);
    };
    await choose('Excluding Someday');
    await expect(all.locator('.count')).toHaveText(String(rest));
    await choose('Including Someday');
    await expect(all.locator('.count')).toHaveText(String(rest + 1));
    await choose('Off');
    await expect(all.locator('.count')).toHaveCount(0);
  });

  test('[VIEW-22] [UI-10] ADR 262: the editor\'s "Parent shows" chooses progress, "1/4" with a bar on a parent; completing a task below fills it', async ({
    app: page,
  }) => {
    const editor = viewEditor(page);
    await openView(page, 'Today');
    const home = row(page, 'Home'); // the fixture's Home: three open tasks below it and one done
    await expect(home.locator('.count > [aria-hidden]')).toHaveText('3'); // the open count, every view's default
    const choose = async (label: string) => {
      await palette(page, 'Edit view');
      const below = editor.getByRole('combobox', { name: 'Parent shows' });
      await below.focus();
      await below.selectOption({ label });
      await page.keyboard.press(`${mod}+Enter`);
      await expect(editor).toHaveCount(0);
    };
    await choose('Progress (done of all)');
    await expect(home.locator('.progress .done')).toHaveText('1/4');
    await expect(home.locator('.progress')).toHaveAttribute(
      'title',
      '1 of 4 done, at all levels · 2 open in this view',
    );
    await palette(page, 'Renew car insurance'); // quick find selects it alone
    await expect(row(page, 'Renew car insurance')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('x');
    await expect(home.locator('.progress .done')).toHaveText('2/4');
    await choose('Open subtasks');
    await expect(home.locator('.count > [aria-hidden]')).toHaveText('2');
  });

  test('[UI-20] [UI-21] the view options button opens the editor; Builder and Text edit the same filter; saving applies it', async ({
    app: page,
  }) => {
    await openView(page, 'Upcoming');
    await editViewByMenu(page);
    const editor = viewEditor(page);
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('textbox', { name: 'View name' })).toHaveValue('Upcoming');

    // Builder: one row per condition, the text shown underneath.
    const asText = editor.getByRole('region', { name: 'As text' });
    await expect(asText).toContainText('do > today');
    const fields = () =>
      editor
        .getByRole('combobox', { name: 'Field' })
        .evaluateAll((els) => els.map((e) => (e as HTMLSelectElement).value));
    await expect.poll(fields).toEqual(expect.arrayContaining(['status', 'do_date']));

    // Sections: layout (a list, with no choice of a layout still to come: [UI-21], [VIEW-07]), display, rules, preview.
    await expect(editor.getByRole('button', { name: /Board|Calendar/ })).toHaveCount(0);
    await expect(editor.getByRole('combobox', { name: 'Hierarchy' })).toBeVisible();
    // Custom properties are in the sort list by name (the key is what's stored).
    await editor.getByRole('button', { name: '+ Sort' }).click();
    await expect(
      editor.getByRole('combobox', { name: 'Sort 1' }).locator('option', { hasText: 'Waiting on' }),
    ).toHaveCount(1);
    await editor.getByRole('button', { name: 'Remove sort 1' }).click();
    await expect(editor.getByRole('combobox', { name: 'Completed subtasks' })).toHaveCount(0); // removed (ADR 023)
    await expect(editor.getByRole('region', { name: 'Live preview' })).toContainText(/\d+ tasks/);
    await expect(editor.getByRole('region', { name: 'Drop rules' })).toContainText(
      'A task changed by these rules will match this view.',
    ); // Upcoming's rule is explicit (do → tomorrow)

    // Text: add a condition; the Builder shows it as a new row.
    await editor.getByRole('tab', { name: 'Text' }).click();
    const text = editor.getByRole('textbox', { name: 'Filter text' });
    await text.fill('do > today & open & #work');
    await editor.getByRole('tab', { name: 'Builder' }).click();
    await expect(asText).toContainText('#work');
    await expect(editor.getByRole('combobox', { name: 'Value', exact: true }).last()).toHaveValue('work');

    // A bad value blocks saving and points at its row.
    await editor.getByRole('tab', { name: 'Text' }).click();
    await text.fill('do > today & priority >= P9');
    await expect(editor.getByRole('alert')).toContainText('P9');
    await expect(editor.getByRole('button', { name: 'Save view' })).toBeDisabled();
    await text.fill('do > today & open & #work');

    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toBeHidden();
    await expect(screenTitle(page)).toHaveText('Upcoming');
    await expect(page.getByTitle(/^Filter:.*#work/)).toBeVisible();
  });

  test('[UI-21] [SYNC-03] a change from another device while the editor is open updates its preview (ADR 099)', async ({
    app: page,
  }) => {
    await page.getByRole('button', { name: 'New view' }).click(); // no rules: nothing else re-reads the schema
    const editor = viewEditor(page, 'new');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('#admin');
    const preview = editor.getByRole('region', { name: 'Live preview' });
    await expect(preview.getByText(/^\d+ tasks?( · \d+ in Someday)?$/)).toHaveText('2 tasks');
    await syncedChange(page, { tag: 'admin', values: { isDeleted: 1 } }); // one of its two tasks loses it elsewhere
    await expect(preview.getByText(/^\d+ tasks?( · \d+ in Someday)?$/)).toHaveText('1 task');
  });

  test('[UI-20] [UI-41] [FILT-19] no SQL tab; Show SQL reveals the compiled SQL; sql:"…" in the text mixes with relative dates', async ({
    app: page,
  }) => {
    await page.keyboard.press('/');
    const editor = viewEditor(page);
    const text = editor.getByRole('textbox', { name: 'Filter text' });
    await expect(text).toBeFocused(); // `/` opens the Text tab
    await expect(editor.getByRole('tab')).toHaveText(['Builder', 'Text']); // [UI-20] (ADR 034)

    // [UI-41] Show SQL: read-only, today's date filled in.
    await expect(editor.getByLabel('Compiled SQL')).toHaveCount(0);
    await editor.getByRole('button', { name: 'Show SQL' }).click();
    await expect(editor.getByLabel('Compiled SQL')).toContainText('"do_date" < \'2026-09-28\''); // do <= today, today being 27 Sep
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
    for (const t of await page.locator('[role=treeitem]:not(.dimmed) .title').allInnerTexts())
      expect(t.length, t).toBeGreaterThan(20);
  });

  test('[VIEW-05] [DROP-08] a new view: its rules are checked, and it lands in the sidebar', async ({ app: page }) => {
    await page.getByRole('button', { name: 'New view' }).click();
    const editor = viewEditor(page, 'new');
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
    await expect(ruleCheck(rules)).toContainText('don’t make the task match');
    await expect(editor.getByRole('button', { name: 'Save view' })).toBeDisabled();
    await rules.getByRole('combobox', { name: 'Rule action' }).selectOption('add');
    await rules.getByRole('combobox', { name: 'Rule value' }).fill('deep');
    await expect(ruleCheck(rules)).toContainText('will match');

    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toBeHidden();
    await expect(screenTitle(page)).toHaveText('Deep work');
    await expect(sidebar(page).getByText('Deep work')).toBeVisible();
  });

  test('[UI-97] a value box for tags or options offers matches as you type; Enter keeps a new tag as typed', async ({
    app: page,
  }) => {
    await openView(page, 'Upcoming');
    await editViewByMenu(page);
    const editor = viewEditor(page);
    const values = editor.getByRole('combobox', { name: 'Value', exact: true });
    const suggestions = page.getByRole('listbox', { name: 'Value', exact: true });

    await editor.getByRole('button', { name: '+ Add condition' }).last().click();
    await editor.getByRole('combobox', { name: 'Field', exact: true }).last().selectOption('tags');
    await editor.getByRole('combobox', { name: 'Operator' }).last().selectOption('has_any');
    const tags = values.nth((await values.count()) - 1); // this condition's box, wherever later rows go
    await tags.fill('');
    await tags.pressSequentially('ho');
    await expect(suggestions.getByRole('option')).toHaveText(['#home']);
    await expect(suggestions.getByRole('option', { selected: true })).toHaveCount(0); // nothing highlighted
    await page.keyboard.press('Escape'); // closes the list, not the editor
    await expect(suggestions).toBeHidden();
    await expect(editor).toBeVisible();
    await tags.pressSequentially('m');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(`[id="${await tags.getAttribute('aria-activedescendant')}"]`)).toHaveText('#home'); // the box names the highlighted option
    await page.keyboard.press('Enter');
    await expect(tags).toHaveValue('home');
    await expect(suggestions).toBeHidden(); // a taken item closes the list
    await tags.pressSequentially(', s');
    await expect(suggestions.getByRole('option')).toHaveText(['#spike', '#sync', '#calls', '#vps']); // starting with s first, then holding it
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(tags).toHaveValue('home, sync');
    await tags.pressSequentially(', brandnew'); // a new tag: nothing to offer, kept as typed
    await expect(suggestions).toBeHidden();
    await page.keyboard.press('Enter');
    await expect(tags).toHaveValue('home, sync, brandnew');
    await expect(editor.getByRole('region', { name: 'As text' })).toContainText('brandnew');

    // A select's options.
    await editor.getByRole('button', { name: '+ Add condition' }).last().click();
    await editor.getByRole('combobox', { name: 'Field', exact: true }).last().selectOption('priority');
    await editor.getByRole('combobox', { name: 'Operator' }).last().selectOption('in');
    await values.last().fill('');
    await values.last().pressSequentially('p');
    await expect(suggestions.getByRole('option')).toHaveText(['P1', 'P2', 'P3', 'P4']);
    await suggestions.getByRole('option', { name: 'P2' }).click();
    await expect(values.last()).toHaveValue('P2');
    await expect(suggestions).toBeHidden();

    // A rule's value box offers tags too.
    const rules = editor.getByRole('region', { name: 'Drop rules' });
    await rules.getByRole('button', { name: '+ Add rule' }).click();
    await rules.getByRole('combobox', { name: 'Rule field' }).last().selectOption('tags');
    await rules.getByRole('combobox', { name: 'Rule action' }).last().selectOption('add');
    await rules.getByRole('combobox', { name: 'Rule value' }).last().pressSequentially('hom');
    await expect(page.getByRole('listbox', { name: 'Rule value' }).getByRole('option')).toHaveText(['#home']);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(rules.getByRole('combobox', { name: 'Rule value' }).last()).toHaveValue('home'); // a tag the filter asks for, so the rules let it save

    // ⌘⏎ saves the view even with an item highlighted: the list's keys take no modifiers.
    await tags.focus();
    await tags.press('End');
    await tags.pressSequentially(', ca');
    await page.keyboard.press('ArrowDown');
    await expect(suggestions.getByRole('option', { selected: true })).toHaveText('#calls');
    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor).toBeHidden();
  });

  test('[DROP-08] a pinned task’s view: the inferred rule names the parent by title and fits its box', async ({
    app: page,
  }) => {
    await page.getByRole('treeitem').filter({ hasText: 'Send invoice' }).first().click({ button: 'right' });
    await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
    await pickerOpen(page, 'Pin as view');
    await page.keyboard.type('Pinned');
    await page.keyboard.press('Enter');
    await expect(screenTitle(page)).toHaveText('Send invoice');
    await editViewByMenu(page);
    const rules = viewEditor(page).getByRole('region', { name: 'Drop rules' });
    const pills = rules.locator('.rule').first().locator('.static'); // an inferred rule's values, shown, not edited
    await expect(pills).toHaveText(['Parent', 'set to', 'Send invoice']);
    await expect(ruleCheck(rules)).toBeVisible(); // so the next line reads the check, not a region gone
    await expect(ruleCheck(rules)).not.toContainText('nothing can be inferred');
    // A long value ends in "…" inside its box instead of running over the "inferred" tag.
    await expect(pills.last()).toHaveCSS('text-overflow', 'ellipsis');
    const [value, tag] = await Promise.all([
      pills.last().boundingBox(),
      rules.locator('.rule').first().locator('.tag').boundingBox(),
    ]);
    expect((value?.x ?? 0) + (value?.width ?? 0)).toBeLessThanOrEqual(tag?.x ?? 0);
  });

  test('[VIEW-05] pin a task as a view of its open tasks in a new sidebar group', async ({ app: page }) => {
    // Find the task with the palette (it selects it), then pin it.
    await palette(page, 'Todo app');
    await expect(taskPane(page)).toBeVisible();
    await palette(page, 'Pin as view');
    await pickerOpen(page, 'Pin as view');
    await page.keyboard.type('Projects');
    await page.keyboard.press('Enter');
    await expect(screenTitle(page)).toHaveText('Todo app');
    await expect(page.getByTitle(/^Filter:/)).toHaveAttribute('title', /^Filter: open · under:"Todo app"/); // only open tasks
    const nav = sidebar(page);
    await expect(nav.getByText('Projects')).toBeVisible();
  });
});
