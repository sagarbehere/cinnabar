import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support/fixtures';
import { enterTasks, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row } from './support/rows';
import { lingerMs } from './support/timing';

const LINGER = lingerMs(700);

const open = (page: Page) => openApp(page, { linger: LINGER });
const newTask = (page: Page, title: string) => enterTasks(page, [title], 'n');

test.describe('Inbox and leaving a view', () => {
  test('[DATA-28] [CMD-19] a task and the subtasks added to it in the Inbox stay there, nested', async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+1`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inbox');
    await expect(row(page, 'Buy printer paper')).toBeVisible(); // flagged in the fixture ([DATA-28])
    // [CMD-27] One entry: a task, then Tab for a subtask of it, then Tab again for one under that.
    await enterTasks(page, ['Plan the trip', 'Tab Book flights', 'Tab Pack'], 'n');
    await page.waitForTimeout(LINGER * 2); // nothing is leaving
    await expect(row(page, 'Plan the trip')).toHaveAttribute('aria-level', '1');
    await expect(row(page, 'Book flights')).toHaveAttribute('aria-level', '2');
    await expect(row(page, 'Pack')).toBeVisible();

    // Undated, so in Anytime too ([VIEW-12], ADR 020); "Mark processed" (E) takes the branch out of the Inbox.
    await page.keyboard.press(`${mod}+4`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anytime');
    await expect(row(page, 'Book flights')).toBeVisible();
    await page.keyboard.press(`${mod}+1`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inbox');
    await row(page, 'Plan the trip').click();
    await expect(row(page, 'Plan the trip')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('e');
    // [UI-46] The branch stays for its countdown, marked with where it goes, then leaves together.
    await expect(row(page, 'Plan the trip')).toContainText('→ Anytime');
    await expect(row(page, 'Book flights')).toContainText('→ Anytime');
    await expect(row(page, 'Plan the trip')).toHaveCount(0, { timeout: LINGER * 4 });
    await expect(row(page, 'Book flights')).toHaveCount(0); // it followed its parent
    await page.keyboard.press(`${mod}+4`);
    await expect(row(page, 'Book flights')).toBeVisible();
  });

  test('[CMD-33] X completes and removes a task at once; the next is selected, so X X X runs down the list', async ({ page }) => {
    await open(page);
    await row(page, 'Call electrician about the inverter').click();
    const selected = page.getByRole('treeitem', { selected: true });
    for (let i = 0; i < 3; i++) {
      const t = await selected.locator('.title').innerText();
      await page.keyboard.press('x');
      const asked = await Promise.race([ // [TREE-11] a task with open subtasks asks first
        page.getByRole('alertdialog').waitFor().then(() => true),
        // (By the DOM: while the dialog is open the list is hidden from role queries, so a role query would find the row gone.)
        page.locator('[role=treeitem]').filter({ hasText: t }).first().waitFor({ state: 'detached' }).then(() => false),
      ]);
      if (asked) await page.keyboard.press('Enter');
      await expect(row(page, t)).toHaveCount(0); // gone at once: no countdown to wait for
      await expect(page.locator('.countdown')).toHaveCount(0);
      await expect(selected).toHaveCount(1); // [UI-48] the next task is selected, ready for the next X
      await expect(selected.locator('.title')).not.toHaveText(t);
    }
  });

  test('[UI-17] the countdown pauses while the task is being edited and restarts after', async ({ page }) => {
    await open(page);
    const task = row(page, 'Call electrician about the inverter');
    await task.click();
    await page.keyboard.press('d'); // a do date moves it out of Today, so it lingers
    await pickerOpen(page, 'Do date');
    await page.getByRole('option', { name: /Tomorrow/ }).click();
    await expect(task.locator('.countdown')).toBeVisible();
    await page.keyboard.press('Enter'); // rename (the title is now an input, so find the row by selection)
    const editing = page.getByRole('treeitem', { selected: true });
    await expect(editing.getByRole('combobox', { name: 'Title' })).toBeFocused();
    await expect(editing.locator('.remaining')).not.toHaveClass(/running/);
    await page.waitForTimeout(LINGER * 2);
    await expect(editing.locator('.countdown')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(task.locator('.remaining')).toHaveClass(/running/);
    await expect(task).toHaveCount(0, { timeout: LINGER * 4 });
  });

  test('[UI-46] a task edited so it no longer matches stays, marked with its destination, then leaves', async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+1`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inbox');
    const task = row(page, 'Buy printer paper');
    await task.click();
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await page.keyboard.type('tmrw');
    await expect(page.getByRole('option', { name: /Mon 28 Sep/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(task).toContainText('→ Upcoming · ');
    await expect(task).toHaveClass(/leaving/);
    await expect(task).toHaveAttribute('aria-selected', 'true'); // still selected, and still leaving
    await expect(task).toHaveCount(0, { timeout: LINGER * 4 });
    await expect(page.getByText(/Added to/)).toHaveCount(0); // no toast for an edit
    await page.keyboard.press(`${mod}+3`);
    await expect(row(page, 'Buy printer paper')).toBeVisible();
  });

  test('[UI-46] undo during the countdown keeps the edited task in the view', async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+1`);
    const task = row(page, 'Buy printer paper');
    await task.click();
    await page.keyboard.press('e');
    await expect(task).toContainText('→ Anytime');
    await page.keyboard.press(`${mod}+z`);
    await expect(task).not.toContainText('→');
    await page.waitForTimeout(LINGER * 2);
    await expect(task).toBeVisible();
  });

  test('[UI-46] moving a task to another view removes it at once', async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+1`);
    await row(page, 'Buy printer paper').click();
    await page.keyboard.press('m');
    await pickerOpen(page, 'Move to…');
    await page.keyboard.type('Someday');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Buy printer paper')).toHaveCount(0, { timeout: LINGER / 2 });
  });

  test('[UI-17] the countdown pauses while a text field has the focus with the task selected, and restarts when it leaves', async ({ page }) => {
    await open(page);
    const task = row(page, 'Call electrician about the inverter');
    await task.click();
    await page.keyboard.press('Space'); // its details, beside the list
    const notes = page.getByRole('region', { name: 'Task details' }).getByRole('textbox', { name: 'Notes' });
    await expect(notes).toBeVisible();
    await page.keyboard.press('d'); // a do date moves it out of Today, so it lingers
    await pickerOpen(page, 'Do date');
    await page.getByRole('option', { name: /Tomorrow/ }).click();
    await expect(task.locator('.remaining')).toHaveClass(/running/);
    await notes.click();
    await expect(task.locator('.remaining')).not.toHaveClass(/running/);
    await page.waitForTimeout(LINGER * 2);
    await expect(task.locator('.countdown')).toBeVisible();
    await notes.blur();
    await expect(task.locator('.remaining')).toHaveClass(/running/);
    await expect(task).toHaveCount(0, { timeout: LINGER * 4 });
  });

  test('[UI-17] leaving the view ends every countdown', async ({ page }) => {
    await open(page);
    await row(page, 'Call electrician about the inverter').click();
    await page.keyboard.press('x');
    await page.keyboard.press(`${mod}+4`);
    await page.keyboard.press(`${mod}+2`);
    await expect(row(page, 'Call electrician about the inverter')).toHaveCount(0);
  });

  test('[UI-42] [CMD-20] a new task that belongs elsewhere is shown with its destination, then leaves', async ({ page }) => {
    await open(page);
    // A view that can't hold new tasks: it filters on title text.
    await page.getByRole('button', { name: 'New view' }).click();
    const editor = page.getByRole('form', { name: 'New view' });
    await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
    await page.keyboard.type('Bank errands');
    await editor.getByRole('tab', { name: 'Text' }).click();
    // (It also matches "Renew car insurance", so there is another row to move to.)
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & (title contains "bank" | title contains "insurance")');
    await page.keyboard.press(`${mod}+Enter`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bank errands');

    await newTask(page, 'Call the plumber');
    const created = row(page, 'Call the plumber');
    await expect(created).toContainText('→ Inbox');
    await expect(created).toHaveClass(/leaving/);
    await expect(page.getByText('Added to Inbox: Bank errands can’t hold new tasks')).toBeVisible();
    await expect(created.locator('.remaining')).toHaveClass(/running/);
    await expect(created).toHaveCount(0, { timeout: LINGER * 6 });
    await page.keyboard.press(`${mod}+1`);
    await expect(row(page, 'Call the plumber')).toBeVisible();
  });

  test('[UI-42] undo during the countdown removes the new task at once', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'New view' }).click();
    const editor = page.getByRole('form', { name: 'New view' });
    await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
    await page.keyboard.type('Bank errands');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & title contains "bank"');
    await page.keyboard.press(`${mod}+Enter`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bank errands');
    await newTask(page, 'Call the plumber');
    await page.keyboard.press(`${mod}+z`);
    await expect(row(page, 'Call the plumber')).toHaveCount(0);
  });
});
