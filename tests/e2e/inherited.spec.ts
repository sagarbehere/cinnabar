import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { screenTitle, settings, sidebar } from './support/landmarks';


async function dragTo(page: Page, title: string, target: ReturnType<Page['getByRole']>) {
  const box = (await row(page, title).locator('.title').boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + box.height / 2 + 12, { steps: 3 });
  const t = (await target.boundingBox())!;
  await page.mouse.move(t.x + 40, t.y + t.height / 2, { steps: 8 });
  await expect(target).toHaveClass(/over/);
  await page.mouse.up();
}

test.describe('inherited fields and rows', () => {
  test('[UI-43] a top-level context task is a normal, dimmed task row: selectable, openable', async ({ app: page }) => {
    const app = row(page, 'Todo app');
    await expect(app).toHaveClass(/dimmed/);
    await expect(app.getByRole('checkbox')).toBeVisible();
    await expect(page.locator('.heading')).toHaveCount(0); // no headings in a view grouped by top-level task
    await app.click();
    await page.keyboard.press('Space');
    await expect(taskPane(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Todo app');
  });

  test('[UI-44] an inherited deadline shows muted on the subtask, and the detail pane names its source', async ({ app: page }) => {
    const sql = row(page, 'Raw SQL WHERE through Kysely');
    await expect(sql.locator('.deadline.inherited')).toContainText('Sat 3 Oct');
    await expect(row(page, 'Evolu spike').locator('.deadline')).not.toHaveClass(/inherited/);
    await sql.click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toContainText('from Evolu spike');
  });

  test('[VIEW-14] [DATA-28] dropping a parent on the Inbox brings its whole branch', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+4`);
    await expect(screenTitle(page)).toHaveText('Anytime');
    await expect(row(page, 'File receipts')).toBeVisible();
    await dragTo(page, 'Finances', sidebar(page).getByRole('button', { name: /^Inbox/ }));
    await page.keyboard.press(`${mod}+1`);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await expect(row(page, 'Finances')).toBeVisible();
    await expect(row(page, 'File receipts')).toBeVisible(); // the subtask followed
  });

  test('[PROP-17] switching deadline inheritance off in Settings', async ({ app: page }) => {
    await expect(row(page, 'Raw SQL WHERE through Kysely').locator('.deadline')).toBeVisible();
    await page.keyboard.press(`${mod}+,`);
    const screen = settings(page);
    await screen.getByRole('button', { name: 'Properties' }).click();
    await screen.getByRole('navigation', { name: 'Properties' }).getByRole('button', { name: /^Deadline/ }).click(); // ADR 206: its panel
    await screen.getByRole('checkbox', { name: 'Deadline inherited by subtasks' }).click(); // moves once written (`takeCheckboxTap`)
    await expect(screen.getByRole('checkbox', { name: 'Deadline inherited by subtasks' })).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(row(page, 'Raw SQL WHERE through Kysely').locator('.deadline')).toHaveCount(0);
  });

  test('[VIEW-15] All tasks shows everything, including completed tasks', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+7`);
    await expect(screenTitle(page)).toHaveText('All tasks');
    await expect(row(page, 'Book dentist')).toBeVisible(); // completed
    await expect(row(page, 'Learn Rust properly')).toBeVisible(); // Someday
    await expect(row(page, 'Buy printer paper')).toBeVisible(); // Inbox
  });
});
