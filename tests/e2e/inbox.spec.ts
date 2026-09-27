import type { Page } from '@playwright/test';
import { APP, expect, pickerOpen, row, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const LINGER = 700;

async function open(page: Page) {
  await page.goto(`${APP}&linger=${LINGER}`);
  await expect(page.getByRole('treeitem').first()).toBeVisible();
}
async function newTask(page: Page, title: string, key = 'n') {
  await page.keyboard.press(key);
  await pickerOpen(page);
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(row(page, title)).toBeVisible();
}

test.describe('Inbox and leaving a view', () => {
  test('[DATA-28] [CMD-19] a task and the subtasks added to it in the Inbox stay there, nested', async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+1`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inbox');
    await expect(row(page, 'Buy printer paper')).toBeVisible(); // [DATA-29] flagged by the fixture/migration
    await newTask(page, 'Plan the trip');
    await newTask(page, 'Book flights', 'Shift+N');
    await newTask(page, 'Pack', 'Shift+N');
    await page.waitForTimeout(LINGER * 2); // nothing is leaving
    await expect(row(page, 'Plan the trip')).toHaveAttribute('aria-level', '1');
    await expect(row(page, 'Book flights')).toHaveAttribute('aria-level', '2');
    await expect(row(page, 'Pack')).toBeVisible();

    // Undated, so in Anytime too ([VIEW-12], ADR 020); "Mark processed" (E) takes the branch out of the Inbox.
    await page.keyboard.press(`${mod}+5`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anytime');
    await expect(row(page, 'Book flights')).toBeVisible();
    await page.keyboard.press(`${mod}+1`);
    await row(page, 'Plan the trip').click();
    await expect(row(page, 'Plan the trip')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('e');
    await expect(row(page, 'Plan the trip')).toHaveCount(0);
    await expect(row(page, 'Book flights')).toHaveCount(0); // it followed its parent
    await page.keyboard.press(`${mod}+5`);
    await expect(row(page, 'Book flights')).toBeVisible();
  });

  test('[UI-17] a completed task stays struck through with a countdown, paused while selected, then leaves', async ({ page }) => {
    await open(page);
    const task = row(page, 'Call electrician about the inverter');
    await task.click();
    await page.keyboard.press('x');
    await expect(task).toHaveClass(/struck/);
    await expect(task.locator('.countdown')).toBeVisible();
    await page.waitForTimeout(LINGER * 2);
    await expect(task).toBeVisible(); // still selected: paused
    await expect(task.locator('.remaining')).not.toHaveClass(/running/);
    await page.keyboard.press('ArrowDown'); // moving on starts the countdown
    await expect(task.locator('.remaining')).toHaveClass(/running/);
    await expect(task).toHaveCount(0, { timeout: LINGER * 4 });
  });

  test('[UI-17] leaving the view ends every countdown', async ({ page }) => {
    await open(page);
    await row(page, 'Call electrician about the inverter').click();
    await page.keyboard.press('x');
    await page.keyboard.press(`${mod}+5`);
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
    await expect(created.locator('.remaining')).not.toHaveClass(/running/); // selected: paused
    await row(page, 'Renew car insurance').click(); // move off it: the countdown runs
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
