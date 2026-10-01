import type { Page } from '@playwright/test';
import { expect, pickerOpen, row, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const dialog = (page: Page) => page.getByRole('alertdialog');
const toast = (page: Page) => page.getByRole('status');
const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Views' });
const notice = (page: Page) => page.getByRole('region', { name: 'About this view' });

async function pin(page: Page, title: string) {
  await row(page, title).click({ button: 'right' });
  await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
  await pickerOpen(page, 'Pin as view');
  await page.keyboard.type('Projects');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
}

test.describe('completing a task with open subtasks (ADR 044)', () => {
  test('[TREE-11] asks first: Esc cancels, O completes only the task, Enter completes them all', async ({ app: page }) => {
    const spike = row(page, 'Evolu spike');
    await spike.getByRole('checkbox').click();
    await expect(dialog(page)).toContainText(/Complete “Evolu spike” and its \d+ open subtasks\?/);
    const n = Number((await dialog(page).textContent())!.match(/its (\d+) open/)![1]);
    await expect(dialog(page).getByRole('button')).toHaveText([/Cancel\s*Esc/, /Only this one\s*O/, /Complete all\s*⏎/]);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(spike.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    await expect(toast(page)).toHaveCount(0);

    await page.keyboard.press('x'); // the row stays selected
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('o');
    await expect(dialog(page)).toHaveCount(0);
    await expect(toast(page)).toContainText('Completed “Evolu spike”');
    await expect(toast(page)).not.toContainText('subtasks');
    await expect(row(page, 'iOS persistence test').getByRole('checkbox')).toHaveAttribute('aria-checked', 'false'); // still open
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(spike.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');

    await spike.click();
    await page.keyboard.press('x');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(toast(page)).toContainText(`Completed “Evolu spike” and ${n} subtasks`);
    await expect(row(page, 'iOS persistence test')).toHaveCount(0);
  });

  test('[TREE-11] several selected tasks: one question for all of them, with "Only these"', async ({ app: page }) => {
    await row(page, 'Evolu spike').click();
    await row(page, 'Call electrician about the inverter').click({ modifiers: [mod] });
    await page.keyboard.press('x');
    await expect(dialog(page)).toContainText(/Complete 2 tasks and their \d+ open subtasks\?/);
    await expect(dialog(page).getByRole('button', { name: /Only these/ })).toBeVisible();
    await dialog(page).getByRole('button', { name: /Only these/ }).click();
    await expect(toast(page)).toContainText('Completed 2 tasks');
    await expect(row(page, 'iOS persistence test').getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
  });
});

test.describe('a view of a finished branch (ADR 044)', () => {
  test('[VIEW-17] when its task is done the view is muted with ✓, and opening it says so, with Unpin and Delete view', async ({ app: page }) => {
    await pin(page, 'Evolu spike');
    const link = sidebar(page).getByRole('button', { name: /^Evolu spike/ });
    await expect(link).not.toHaveClass(/finished/);
    await page.keyboard.press(`${mod}+2`); // Today
    await row(page, 'Evolu spike').click();
    await page.keyboard.press('x');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(link).toHaveClass(/finished/);
    await expect(link).toHaveAttribute('title', /“Evolu spike” is done/);

    await link.click();
    await expect(notice(page)).toContainText('“Evolu spike” is done.');
    await expect(notice(page).getByRole('button')).toHaveText(['Unpin from sidebar', 'Delete view']);
    await notice(page).getByRole('button', { name: 'Delete view' }).click();
    await expect(link).toHaveCount(0);
  });

  test('[VIEW-17] [PROP-12] in the Trash it offers Restore; deleted forever, the view needs repair', async ({ app: page }) => {
    await pin(page, 'Evolu spike');
    const link = sidebar(page).getByRole('button', { name: /^Evolu spike/ });
    await page.keyboard.press(`${mod}+2`); // Today
    await row(page, 'Evolu spike').click();
    await page.keyboard.press('Backspace');
    await expect(link).toHaveAttribute('title', /“Evolu spike” is in the Trash/);

    await link.click();
    await expect(notice(page)).toContainText('“Evolu spike” is in the Trash.');
    await expect(notice(page).getByRole('button')).toHaveText(['Restore task', 'Unpin from sidebar', 'Delete view']);
    await notice(page).getByRole('button', { name: 'Restore task' }).click();
    await expect(notice(page)).toHaveCount(0);
    await expect(row(page, 'iOS persistence test')).toBeVisible(); // the branch is back
    await expect(link).not.toHaveClass(/finished/);

    await page.keyboard.press(`${mod}+2`);
    await row(page, 'Evolu spike').click();
    await page.keyboard.press('Backspace');
    await sidebar(page).getByRole('button', { name: /^Trash/ }).click();
    await page.getByRole('region', { name: 'Trash' }).getByRole('option').filter({ hasText: 'Evolu spike' }).click();
    await page.keyboard.press('Backspace'); // delete forever
    await expect(page.getByRole('region', { name: 'Trash' }).getByRole('option').filter({ hasText: 'Evolu spike' })).toHaveCount(0);
    await expect(link.locator('.repair')).toHaveAttribute('title', 'Needs repair: the task it showed was deleted forever');

    await link.click();
    await expect(notice(page)).toContainText('The task this view showed was deleted forever.');
    await expect(notice(page).getByRole('button')).toHaveText(['Delete view']);
  });
});
