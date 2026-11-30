import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support/fixtures';
import { enterTasks, newViewByText, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane, pointerAway } from './support/rows';
import { LONG_LINGER, pastCountdown, scaledMs, SHORT_LINGER, WATCHED_LINGER } from './support/timing';
import { screenTitle } from './support/landmarks';
import { openViewByKey } from './support/screens';

const LINGER = SHORT_LINGER;

const open = (page: Page) => openApp(page, { linger: LINGER });
const WATCHED = WATCHED_LINGER;
/** [UI-17] A pause proven: longer than the countdown left when it paused (at most all of it), and a second for the refresh that would remove the task (R-311 had twice the countdown). */
const PAUSE_PROVEN = WATCHED + scaledMs(1_000);
const newTask = (page: Page, title: string) => enterTasks(page, [title], 'n');

test.describe('Inbox and leaving a view', () => {
  test('[DATA-28] [CMD-19] a task and the subtasks added to it in the Inbox stay there, nested', async ({ page }) => {
    await openApp(page, { linger: WATCHED });
    await openViewByKey(page, 1);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await expect(row(page, 'Buy printer paper')).toBeVisible(); // flagged in the fixture ([DATA-28])
    // [CMD-27] One entry: a task, then Tab for a subtask of it, then Tab again for one under that.
    await enterTasks(page, ['Plan the trip', 'Tab Book flights', 'Tab Pack'], 'n');
    await expect(row(page, 'Plan the trip')).toHaveAttribute('aria-level', '1');
    await expect(row(page, 'Book flights')).toHaveAttribute('aria-level', '2');
    await expect(row(page, 'Pack')).toBeVisible();
    await expect(page.locator('[role=treeitem].leaving')).toHaveCount(0); // drawn, and nothing is leaving: a task that leaves is marked when drawn

    // Undated, so in Anytime too ([VIEW-12], ADR 020); "Mark processed" (E) takes the branch out of the Inbox.
    await openViewByKey(page, 4);
    await expect(screenTitle(page)).toHaveText('Anytime');
    await expect(row(page, 'Book flights')).toBeVisible();
    await openViewByKey(page, 1);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await row(page, 'Plan the trip').click();
    await expect(row(page, 'Plan the trip')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('e');
    // [UI-46] The branch stays for its countdown, marked with where it goes, then leaves together.
    await expect(row(page, 'Plan the trip')).toContainText('→ Anytime');
    await expect(row(page, 'Book flights')).toContainText('→ Anytime');
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Plan the trip')).toHaveCount(0, { timeout: pastCountdown(WATCHED) });
    await expect(row(page, 'Book flights')).toHaveCount(0); // it followed its parent
    await openViewByKey(page, 4);
    await expect(row(page, 'Book flights')).toBeVisible();
  });

  test('[CMD-33] X completes a task, which stays a moment, ticked; the next is selected at once, so X X X runs down the list', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED }); // its checks run while the tasks stay (R-311)
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await row(page, 'Call electrician about the inverter').click();
    const selected = page.getByRole('treeitem', { selected: true });
    const done: string[] = [];
    for (let i = 0; i < 3; i++) {
      const t = await selected.locator('.title').innerText();
      await page.keyboard.press('x');
      const asked = await Promise.race([
        // [TREE-11] a task with open subtasks asks first
        page
          .getByRole('alertdialog')
          .waitFor()
          .then(() => true),
        // (By the DOM: while the dialog is open the list is hidden from role queries.)
        page
          .locator('[role=treeitem][aria-selected=true] .title')
          .filter({ hasNotText: t })
          .first()
          .waitFor()
          .then(() => false),
      ]);
      if (asked) await page.keyboard.press('Enter');
      await expect(selected).toHaveCount(1); // [UI-48] the next task is selected at once, ready for the next X
      await expect(selected.locator('.title')).not.toHaveText(t);
      done.push(t);
    }
    // ADR 192: the last one is still there, ticked, with no countdown ring
    await expect(row(page, done[2]!).getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.countdown')).toHaveCount(0);
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    for (const t of done) await expect(row(page, t)).toHaveCount(0, { timeout: pastCountdown(WATCHED) });
  });

  test('[UI-17] the countdown pauses while the task is being edited and restarts after', async ({ page }) => {
    await openApp(page, { linger: WATCHED }); // its checks run inside the countdown (R-311)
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
    await page.waitForTimeout(PAUSE_PROVEN); // had it run on, the task would be gone by now
    await expect(editing.locator('.countdown')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(task.locator('.remaining')).toHaveClass(/running/);
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(task).toHaveCount(0, { timeout: pastCountdown(WATCHED) });
  });

  test('[UI-46] a task edited so it no longer matches stays, marked with its destination, then leaves', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED });
    await openViewByKey(page, 1);
    await expect(screenTitle(page)).toHaveText('Inbox');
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
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(task).toHaveCount(0, { timeout: pastCountdown(WATCHED) });
    await expect(page.getByText(/Added to/)).toHaveCount(0); // no toast for an edit
    await openViewByKey(page, 3);
    await expect(row(page, 'Buy printer paper')).toBeVisible();
  });

  test('[UI-46] moving a task to another view removes it at once', async ({ page }) => {
    await open(page);
    await openViewByKey(page, 1);
    await expect(screenTitle(page)).toHaveText('Inbox'); // its row, not the last view's: the switch is queued, and ends that one's selection
    await row(page, 'Buy printer paper').click();
    await page.keyboard.press('m');
    await pickerOpen(page, 'Move to…');
    await page.keyboard.type('Someday');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Buy printer paper')).toHaveCount(0, { timeout: LINGER / 2 });
  });

  test('[VIEW-12] [DROP-05] [DATA-63] [DATA-64] an Inbox task moved to Anytime or to Today leaves the Inbox for good; a Someday task moved to Today leaves Someday', async ({
    page,
  }) => {
    await open(page);
    const moveTo = async (title: string, view: string) => {
      await row(page, title).click();
      await page.keyboard.press('m');
      await pickerOpen(page, 'Move to…');
      await page.keyboard.type(view);
      await page.keyboard.press('Enter');
    };
    await openViewByKey(page, 1);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await moveTo('Buy printer paper', 'Anytime'); // it matched Anytime already: the move processes it
    await expect(page.getByText('out of the Inbox')).toBeVisible(); // the toast ([DROP-09])
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Buy printer paper')).toHaveCount(0, { timeout: pastCountdown(LINGER) });
    await newTask(page, 'Call the plumber');
    await moveTo('Call the plumber', 'Today');
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Call the plumber')).toHaveCount(0, { timeout: pastCountdown(LINGER) });

    await openViewByKey(page, 2);
    await expect(screenTitle(page)).toHaveText('Today');
    await row(page, 'Call the plumber').click();
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await page.getByRole('option', { name: /Clear/ }).click(); // its date removed: it doesn't come back to the Inbox
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Call the plumber')).toHaveCount(0, { timeout: pastCountdown(LINGER) });
    await openViewByKey(page, 1);
    await expect(screenTitle(page)).toHaveText('Inbox');
    for (const title of ['Buy printer paper', 'Call the plumber']) await expect(row(page, title)).toHaveCount(0);
    await openViewByKey(page, 4);
    await expect(screenTitle(page)).toHaveText('Anytime');
    for (const title of ['Buy printer paper', 'Call the plumber']) await expect(row(page, title)).toBeVisible();

    await openViewByKey(page, 5);
    await expect(screenTitle(page)).toHaveText('Someday');
    await moveTo('Learn Rust properly', 'Today');
    await expect(page.getByText(/out of Someday/)).toBeVisible();
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(row(page, 'Learn Rust properly')).toHaveCount(0, { timeout: pastCountdown(LINGER) });
    await openViewByKey(page, 2);
    await expect(row(page, 'Learn Rust properly')).toBeVisible();
  });

  test('[UI-17] the countdown pauses while a text field has the focus with the task selected, and restarts when it leaves', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED }); // its checks run inside the countdown (R-311)
    const task = row(page, 'Call electrician about the inverter');
    await task.click();
    await page.keyboard.press('Space'); // its details, beside the list
    const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
    await expect(notes).toBeVisible();
    await page.keyboard.press('d'); // a do date moves it out of Today, so it lingers
    await pickerOpen(page, 'Do date');
    await page.getByRole('option', { name: /Tomorrow/ }).click();
    await expect(task.locator('.remaining')).toHaveClass(/running/);
    await notes.click();
    await expect(task.locator('.remaining')).not.toHaveClass(/running/);
    await page.waitForTimeout(PAUSE_PROVEN); // had it run on, the task would be gone by now
    await expect(task.locator('.countdown')).toBeVisible();
    await notes.blur();
    await expect(task.locator('.remaining')).toHaveClass(/running/);
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(task).toHaveCount(0, { timeout: pastCountdown(WATCHED) });
  });

  test('[UI-42] [CMD-20] a new task that belongs elsewhere is shown with its destination, then leaves', async ({
    page,
  }) => {
    await openApp(page, { linger: WATCHED });
    // A view that can't hold new tasks: it filters on title text.
    // (It also matches "Renew car insurance", so there is another row to move to.)
    await newViewByText(page, 'Bank errands', 'open & (title contains "bank" | title contains "insurance")');
    await expect(screenTitle(page)).toHaveText('Bank errands');

    await newTask(page, 'Call the plumber');
    const created = row(page, 'Call the plumber');
    await expect(created).toContainText('→ Inbox');
    await expect(created).toHaveClass(/leaving/);
    await expect(page.getByText('Added to Inbox: Bank errands can’t hold new tasks')).toBeVisible();
    await expect(created.locator('.remaining')).toHaveClass(/running/);
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(created).toHaveCount(0, { timeout: pastCountdown(WATCHED) });
    await openViewByKey(page, 1);
    await expect(row(page, 'Call the plumber')).toBeVisible();
  });

  test('[UI-42] undo during the countdown removes the new task at once', async ({ page }) => {
    await openApp(page, { linger: LONG_LINGER }); // gone within an expect's wait: undone, not counted down (R-311, review F1 of 8596c8c)
    await newViewByText(page, 'Bank errands', 'open & title contains "bank"');
    await expect(screenTitle(page)).toHaveText('Bank errands');
    await newTask(page, 'Call the plumber');
    await page.keyboard.press(`${mod}+z`);
    await expect(row(page, 'Call the plumber')).toHaveCount(0);
  });
});
