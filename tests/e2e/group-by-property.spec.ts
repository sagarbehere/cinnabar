import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row } from './support/rows';
import { entryRow } from './support/entry';
import { screenTitle, viewEditor, editViewByMenu } from './support/landmarks';

/** Today grouped by Priority, through the view editor. */
async function todayByPriority(page: Page) {
  await page.keyboard.press(`${mod}+2`);
  await expect(screenTitle(page)).toHaveText('Today');
  await editViewByMenu(page);
  const editor = viewEditor(page);
  await editor.getByRole('combobox', { name: 'Group by' }).selectOption({ label: 'Priority' });
  await editor.getByRole('button', { name: 'Save view' }).click();
  await expect(editor).toBeHidden();
}

/** The heading a task's row is drawn under: the nearest heading above it in the list. */
const headingOf = (page: Page, title: string) => page.locator('.heading, [role=treeitem] .title').evaluateAll((els, t) => {
  let heading: string | null = null;
  for (const el of els) {
    if (el.classList.contains('heading')) heading = el.textContent?.trim() ?? null;
    else if (el.textContent?.trim() === t) return heading;
  }
  return 'not drawn';
}, title);

// ADR 212: Today grouped by Priority. The fixture's Today holds P1 and P2 tasks and tasks with no priority, none at
// P3 or P4 (Sun 27 Sep).
test.describe('a view grouped by a choice property', () => {
  test('[VIEW-18] [UI-21] [UI-43] grouped by Priority: a heading per option that has tasks, in option order, “No value” last', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+2`);
    await expect(screenTitle(page)).toHaveText('Today');
    await editViewByMenu(page);
    const editor = viewEditor(page);
    const groupBy = editor.getByRole('combobox', { name: 'Group by' });
    await expect(groupBy.getByRole('option')).toContainText(['None', 'Top-level task', 'Do date', 'Due date', 'Deadline', 'Priority', 'Energy']);
    await groupBy.selectOption({ label: 'Priority' });
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toBeHidden();
    await expect(page.locator('.heading')).toHaveText(['P1', 'P2', 'No value']);
  });

  test('[CMD-29] [VIEW-18] N on a P2 task makes a task in P2: its entry row is drawn there and the task takes P2', async ({ app: page }) => {
    await todayByPriority(page);
    await row(page, 'Headless Node client on VPS').click();
    await page.keyboard.press('n');
    await expect(entryRow(page)).toBeVisible();
    await page.keyboard.type('Write the relay notes');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect.poll(() => headingOf(page, 'Write the relay notes')).toBe('P2');
  });

  test('[TREE-06] [VIEW-18] a task dragged into P2’s rows takes P2, its toast says so, and Undo puts it back in P1', async ({ app: page }) => {
    await todayByPriority(page);
    expect(await headingOf(page, 'Renew car insurance')).toBe('P1');
    const box = (await row(page, 'Renew car insurance').locator('.title').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + box.height / 2 + 12, { steps: 3 });
    const target = (await row(page, 'Headless Node client on VPS').boundingBox())!;
    await page.mouse.move(box.x + 20, target.y + target.height - 4, { steps: 8 });
    await expect(page.locator('.drop-line')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByText('Priority → P2')).toBeVisible(); // the toast, with Undo
    await expect.poll(() => headingOf(page, 'Renew car insurance')).toBe('P2');
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(() => headingOf(page, 'Renew car insurance')).toBe('P1');
  });
});

