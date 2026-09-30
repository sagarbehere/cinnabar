import { expect, pickerOpen, syncedChange, test } from './support';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

test.describe('view editor', () => {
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

  test('[UI-41] the SQL tab shows the compiled SQL; editing it makes a custom SQL filter', async ({ app: page }) => {
    await page.keyboard.press('/');
    const editor = page.getByRole('form', { name: 'Edit view' });
    await expect(editor.getByRole('textbox', { name: 'Filter text' })).toBeFocused(); // `/` opens the Text tab
    await editor.getByRole('tab', { name: 'SQL' }).click();
    await expect(editor.getByLabel('Compiled SQL')).toContainText('do_date');
    await editor.getByRole('button', { name: 'Edit as SQL' }).click();
    const sql = editor.getByRole('textbox', { name: 'SQL fragment' });
    await sql.fill("status = 'open' AND nonsense_column = 1");
    await expect(editor.getByRole('alert')).toBeVisible(); // [FILT-18]
    await expect(editor.getByRole('button', { name: 'Save view' })).toBeDisabled();
    await sql.fill("status = 'open' AND title LIKE '%app%'");
    await expect(editor.getByRole('alert')).toBeHidden();
    await editor.getByRole('tab', { name: 'Builder' }).click();
    await expect(editor.getByText(/custom SQL: /)).toBeVisible();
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
    const pills = rules.locator('.rule').first().locator('.pill');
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
    await expect(page.getByRole('region', { name: 'Task details' })).toBeVisible();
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

test.describe('settings', () => {
  test('[UI-22] week start and theme', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+,`);
    const settings = page.getByRole('region', { name: 'Settings' });
    await expect(page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'General' })).toHaveAttribute('aria-current', 'page');
    const week = settings.getByRole('combobox', { name: 'Week starts on' });
    await expect(week).toHaveValue('1'); // Monday by default
    await week.selectOption('7');
    await expect(week).toHaveValue('7');
    await settings.getByRole('combobox', { name: 'Theme' }).selectOption('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.keyboard.press('Escape');
    await expect(settings).toBeHidden();
    await expect(page.getByRole('tree')).toBeVisible();
  });

  test('[PROP-03] [PROP-04] [PROP-19] your properties come first; built-in fields are locked; user properties can be created, edited and deleted', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Properties' }).click();
    const list = settings.getByRole('navigation', { name: 'Properties' });
    // [PROP-19] Yours first, then the built-in fields, as in Settings → Views.
    await expect(list.locator('.section')).toHaveText(['Yours', 'Built-in']);
    expect(await list.evaluate((nav) => {
      const children = [...nav.children];
      const index = (text: string) => children.findIndex((c) => c.textContent?.includes(text));
      return index('New property') < index('Built-in') && index('Priority') < index('New property');
    })).toBe(true);
    await expect(list.locator('.locked', { hasText: 'Status' })).toHaveAttribute('title', /can’t be renamed, retyped or deleted/);
    await expect(list.getByRole('button', { name: /Title/ })).toHaveCount(0);
    // [PROP-17] …but whether a built-in field is inherited is the user's choice.
    await expect(list.getByRole('checkbox', { name: 'Deadline inherited by subtasks' })).toBeChecked();
    await expect(list.getByRole('checkbox', { name: 'Do date inherited by subtasks' })).not.toBeChecked();
    await expect(list.getByRole('checkbox', { name: 'Status inherited by subtasks' })).toHaveCount(0);

    await list.getByRole('button', { name: 'New property' }).click();
    const edit = settings.getByRole('region', { name: 'Edit property' });
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText(/Property \d/);
    const name = edit.getByRole('textbox', { name: 'Name' });
    await name.fill('Energy level');
    await name.press('Enter');
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText('Energy level');
    await expect(list.getByRole('button', { name: /Energy level/ })).toBeVisible();

    await edit.getByRole('button', { name: 'Delete…' }).click();
    await edit.getByRole('button', { name: 'Delete Energy level' }).click();
    await expect(list.getByRole('button', { name: /Energy level/ })).toHaveCount(0);
  });

  test('[UI-53] a refresh keeps a pending delete confirmation and a property name being typed', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Properties' }).click();
    await settings.getByRole('navigation', { name: 'Properties' }).getByRole('button', { name: /Energy/ }).click();
    const edit = settings.getByRole('region', { name: 'Edit property' });
    await edit.getByRole('button', { name: 'Delete…' }).click();
    await syncedChange(page);
    await expect(edit.getByRole('button', { name: 'Delete Energy' })).toBeVisible(); // still confirming

    const name = edit.getByRole('textbox', { name: 'Name' });
    await name.click();
    await name.fill('Energy lev');
    await syncedChange(page);
    await expect(name).toHaveValue('Energy lev'); // the half-typed name survives
  });

  test('[EXP-01] export downloads the data as JSON', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+,`);
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Data' }).click();
    const download = page.waitForEvent('download');
    await settings.getByRole('button', { name: 'Export all data as JSON' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`${APP_DISPLAY_NAME.toLowerCase().replace(/\s+/g, '-')}-export-2026-09-27.json`);
  });

  test('[EXP-06] importing into an empty account says how many tasks, views and properties came in', async ({ app: page, browser }) => {
    await page.keyboard.press(`${mod}+,`);
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Data' }).click();
    const download = page.waitForEvent('download');
    await settings.getByRole('button', { name: 'Export all data as JSON' }).click();
    const file = JSON.parse(await (await (await download).createReadStream()).toArray().then((c) => Buffer.concat(c).toString())) as {
      tables: Record<string, { isDeleted?: number }[]>;
    };
    const live = (t: string) => file.tables[t]!.filter((r) => r.isDeleted !== 1).length;

    // A new install: no seed, so only what the app makes for itself.
    const fresh = await (await browser.newContext()).newPage();
    await fresh.goto('/?today=2026-09-27');
    await expect(fresh.getByRole('button', { name: 'Inbox' })).toBeVisible();
    await fresh.keyboard.press(`${mod}+,`);
    const target = fresh.getByRole('region', { name: 'Settings' });
    await target.getByRole('button', { name: 'Data' }).click();
    // A real button (it looks and acts like one) opens the file chooser.
    const choose = target.getByRole('button', { name: 'Import into an empty account: choose a file' });
    await expect(choose).toHaveText('Choose file…');
    expect(await choose.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
    const chooser = fresh.waitForEvent('filechooser');
    await choose.click();
    await (await chooser).setFiles({ name: 'export.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await expect(fresh.getByRole('status')).toContainText(`Imported ${live('task')} tasks, ${live('view')} views and ${live('property_def')} properties`);
    await expect(fresh.getByRole('status')).not.toContainText('updated');
  });
});
