import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { row, taskPane } from './support/rows';
import { screenTitle, sidebar, propertySettings } from './support/landmarks';
import { openSettings, openViewByKey } from './support/screens';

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

  test('[UI-44] an inherited deadline shows muted on the subtask, and the detail pane names its source', async ({
    app: page,
  }) => {
    const sql = row(page, 'Raw SQL WHERE through Kysely');
    await expect(sql.locator('.deadline.inherited')).toContainText('Sat 3 Oct');
    await expect(row(page, 'Evolu spike').locator('.deadline')).not.toHaveClass(/inherited/);
    await sql.click();
    await page.keyboard.press('Space');
    await expect(taskPane(page)).toContainText('from Evolu spike');
  });

  test('[UI-44] a long source goes under the value, whole, inside the pane: never a column a word wide', async ({
    app: page,
  }) => {
    await row(page, 'Evolu spike').click();
    await page.keyboard.press('Enter'); // the row editor, its title selected: typing replaces it
    await page.keyboard.type('Evolu spike, with the storage adapter and the sync harness');
    await page.keyboard.press('Enter');
    await row(page, 'Raw SQL WHERE through Kysely').click();
    await page.keyboard.press('Space');
    const from = taskPane(page).getByText('from Evolu spike, with the storage adapter and the sync harness');
    await expect(from).toBeVisible();
    const date = taskPane(page).getByText('Sat 3 Oct', { exact: true });
    const [box, day, pane] = await Promise.all([from.boundingBox(), date.boundingBox(), taskPane(page).boundingBox()]);
    expect(box!.y).toBeGreaterThanOrEqual(day!.y + day!.height - 1); // under the date, not squeezed beside it
    expect(Math.abs(box!.x - day!.x)).toBeLessThanOrEqual(2); // aligned with the value
    expect(box!.x + box!.width).toBeLessThanOrEqual(pane!.x + pane!.width);
  });

  test('[UI-44] a flag’s long source goes under its choice, aligned with it, inside the pane', async ({
    app: page,
  }) => {
    await openViewByKey(page, 7); // All tasks: the branch stays in view whatever its flags
    await row(page, 'Evolu spike').click();
    await page.keyboard.press('Enter');
    await page.keyboard.type('Evolu spike, with the storage adapter and the sync harness');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await taskPane(page)
      .getByRole('combobox', { name: /Someday/ })
      .selectOption('yes');
    await row(page, 'Raw SQL WHERE through Kysely').click();
    await page.keyboard.press('Space');
    const choice = taskPane(page).getByRole('combobox', { name: /Someday/ });
    await expect(choice).toHaveValue('inherit');
    const value = choice.locator('xpath=..'); // the row's value: its choice, and the source beside or under it
    const from = value.getByText('from Evolu spike, with the storage adapter and the sync harness');
    const [box, select, pane] = await Promise.all([
      from.boundingBox(),
      choice.boundingBox(),
      taskPane(page).boundingBox(),
    ]);
    expect(box!.y).toBeGreaterThanOrEqual(select!.y + select!.height - 1); // under the choice, not squeezed beside it
    expect(Math.abs(box!.x - select!.x)).toBeLessThanOrEqual(2);
    expect(box!.x + box!.width).toBeLessThanOrEqual(pane!.x + pane!.width);
  });

  test('[VIEW-14] [DATA-28] dropping a parent on the Inbox brings its whole branch', async ({ app: page }) => {
    await openViewByKey(page, 4);
    await expect(screenTitle(page)).toHaveText('Anytime');
    await expect(row(page, 'File receipts')).toBeVisible();
    await dragTo(page, 'Finances', sidebar(page).getByRole('button', { name: /^Inbox/ }));
    await openViewByKey(page, 1);
    await expect(screenTitle(page)).toHaveText('Inbox');
    await expect(row(page, 'Finances')).toBeVisible();
    await expect(row(page, 'File receipts')).toBeVisible(); // the subtask followed
  });

  test('[PROP-17] switching deadline inheritance off in Settings', async ({ app: page }) => {
    await expect(row(page, 'Raw SQL WHERE through Kysely').locator('.deadline')).toBeVisible();
    await openSettings(page, 'key');
    const { screen } = await propertySettings(page, /^Deadline/); // ADR 206: its panel
    await screen.getByRole('checkbox', { name: 'Deadline inherited by subtasks' }).click(); // moves once written (`takeCheckboxTap`)
    await expect(screen.getByRole('checkbox', { name: 'Deadline inherited by subtasks' })).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(row(page, 'Raw SQL WHERE through Kysely').locator('.deadline')).toHaveCount(0);
  });

  test('[VIEW-15] All tasks shows everything, including completed tasks', async ({ app: page }) => {
    await openViewByKey(page, 7);
    await expect(screenTitle(page)).toHaveText('All tasks');
    await expect(row(page, 'Book dentist')).toBeVisible(); // completed
    await expect(row(page, 'Learn Rust properly')).toBeVisible(); // Someday
    await expect(row(page, 'Buy printer paper')).toBeVisible(); // Inbox
  });
});
