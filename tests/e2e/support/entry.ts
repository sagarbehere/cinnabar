// Typing into the app: the entry row for new tasks, pickers, the quick filter, "Pin as view", and a new view by its text.
import { expect, type Page } from '@playwright/test';
import { mod } from './keys';
import { screenTitle, viewEditor } from './landmarks';
import { row } from './rows';

/**
 * [UI-59] Opens the quick filter with `F` and types `text` into it, once its field has the focus: keys
 * typed before that are no shortcuts and go nowhere ([CMD-28]), as for a person typing that fast.
 */
export async function filterBy(page: Page, text: string) {
  await page.keyboard.press('f');
  await expect(
    page.getByRole('search', { name: 'Quick filter' }).getByRole('textbox', { name: 'Quick filter' }),
  ).toBeFocused();
  await page.keyboard.type(text);
}

/** [CMD-27] The entry row's name ("New task title", "New subtask title"), as a pattern's source a script in the page can use too. */
export const ENTRY_ROW_NAME = '^New (sub)?task title$';

/** [CMD-27] The entry row for new tasks, by role and name (R-106); none while it is closed. */
export const entryRow = (page: Page) =>
  page.getByRole('tree').getByRole('combobox', { name: new RegExp(ENTRY_ROW_NAME) });

/** [UI-25] The phone's quick-add sheet, and its field (the entry row's). */
export const quickAddSheet = (page: Page) => page.getByRole('dialog', { name: /^New (sub)?task$/ });
export const quickAddField = (page: Page) =>
  quickAddSheet(page).getByRole('combobox', { name: new RegExp(ENTRY_ROW_NAME) });

/**
 * [UI-25] The phone's floating + tapped, once its sheet's field has the focus: on a phone the keyboard comes up only then,
 * so keys typed sooner went nowhere (the full run's FLAKY of 2acbdf9).
 */
export async function openQuickAdd(page: Page) {
  await page.getByRole('button', { name: 'New task' }).tap(); // the floating +, named by its command
  await expect(quickAddField(page)).toBeFocused();
}

/** [CMD-27] The entry row for new tasks, once it's open and focused. */
export async function entryOpen(page: Page) {
  const input = entryRow(page);
  await expect(input).toBeFocused();
  return input;
}

/**
 * [CMD-27] Opens the entry row with `key` (if given), types each title with ⇧Enter after it, to
 * keep adding (ADR 026; a string starting with Tab or Shift+Tab presses that key first), then ends
 * the entry with Esc on the empty row.
 */
export async function enterTasks(page: Page, titles: readonly string[], key?: string) {
  if (key) await page.keyboard.press(key);
  await entryOpen(page);
  for (const t of titles) {
    const [, indent, title] = /^(?:(Tab|Shift\+Tab) )?(.*)$/.exec(t) as unknown as [string, string | undefined, string];
    if (indent) await page.keyboard.press(indent);
    await page.keyboard.type(title);
    await page.keyboard.press('Shift+Enter');
    await expect(row(page, title)).toBeVisible();
    await entryOpen(page);
  }
  await page.keyboard.press('Escape');
  await expect(entryRow(page)).toHaveCount(0);
}

/** Waits until a picker is open with its input focused (as a person would see it before typing). */
export async function pickerOpen(page: Page, name?: string) {
  await expect(page.getByRole('combobox', name ? { name } : {})).toBeFocused();
}

/** [CMD-31] Runs a command from the palette by keyboard: ⌘K, its title (or enough of it), Enter. */
export async function palette(page: Page, command: string) {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await page.keyboard.type(command);
  await page.keyboard.press('Enter');
}

/** "Pin as view" on a task from its right-click menu, into the sidebar group `group`; ends on the new view. */
export async function pinAsView(page: Page, title: string, group: string): Promise<void> {
  await row(page, title).click({ button: 'right' });
  await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
  await pickerOpen(page, 'Pin as view');
  await page.keyboard.type(group);
  await page.keyboard.press('Enter');
  await expect(screenTitle(page)).toHaveText(title);
}

/** A new view from the sidebar's "New view": its name typed, its filter written as text, saved with ⌘Enter. Returns its editor. */
export async function newViewByText(page: Page, name: string, filter: string) {
  await page.getByRole('button', { name: 'New view' }).click();
  const editor = viewEditor(page, 'new');
  await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
  await page.keyboard.type(name);
  await editor.getByRole('tab', { name: 'Text' }).click();
  await editor.getByRole('textbox', { name: 'Filter text' }).fill(filter);
  await page.keyboard.press(`${mod}+Enter`);
  return editor;
}
