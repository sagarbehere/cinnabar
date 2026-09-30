import { expect, lingerMs, pickerOpen, row, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

test.describe('counts (ADR 023)', () => {
  test('[UI-10] a parent shows how many tasks below it are open, at all levels, the same in every view', async ({ app: page }) => {
    const count = row(page, 'Todo app').locator('.count');
    // Todo app > Evolu spike > (Raw SQL, iOS test > (Force-quit, Simulate), Relay, Headless): 7 open below it.
    const n = 7;
    await expect(count.locator('[aria-hidden=true]')).toHaveText(String(n));
    await expect(count).toHaveAttribute('title', `${n} open subtasks, at all levels`);
    await expect(count.locator('.sr-only')).toHaveText(`${n} open subtasks, at all levels`);
    // More than the subtasks Today shows under it: the count is about the task, not the view.
    expect(n).toBeGreaterThan(await page.getByRole('treeitem').filter({ has: page.locator('.title', { hasText: 'Evolu spike' }) }).count());
    await page.keyboard.press(`${mod}+7`); // All tasks
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All tasks');
    await expect(row(page, 'Todo app').locator('.count [aria-hidden=true]')).toHaveText(String(n));
    // A task with nothing open below it has no count.
    await expect(row(page, 'Raw SQL WHERE through Kysely').locator('.count')).toHaveCount(0);

    // When the view shows fewer of them, the label says how many it shows; the number stays.
    await page.keyboard.press(`${mod}+2`); // Today
    await row(page, 'Force-quit and reopen').click();
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await page.keyboard.type('next week');
    await page.keyboard.press('Enter');
    await expect(count.locator('[aria-hidden=true]')).toHaveText(String(n));
    await expect(count).toHaveAttribute('title', `${n} open subtasks, at all levels · ${n - 1} in this view`);
    await expect(count.locator('.sr-only')).toHaveText(`${n} open subtasks, at all levels · ${n - 1} in this view`);
  });

  test('[UI-04] [UI-17] the header counts the view\'s tasks; completed subtasks don\'t appear, and a completed task leaves', async ({ page }) => {
    await page.goto(`/?seed=fixture&today=2026-09-27&linger=${lingerMs(700)}`);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    const sidebarToday = page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: /^Today/ });
    const sidebarCount = Number(await sidebarToday.locator('.count').textContent());
    expect(sidebarCount).toBeGreaterThan(1);
    const subtitle = page.locator('header.header .subtitle');
    await expect(subtitle).toContainText(`· ${sidebarCount} tasks`);
    await expect(page.getByText(/Show \d+ completed/)).toHaveCount(0);

    await row(page, 'Call electrician about the inverter').getByRole('checkbox').click();
    await expect(subtitle).toContainText(`· ${sidebarCount - 1} tasks`); // it stops counting at once
    await expect(row(page, 'Call electrician about the inverter')).toHaveCount(0, { timeout: 3000 });
    await expect(page.getByText(/Show \d+ completed/)).toHaveCount(0); // it leaves; nothing collects it
  });
});
