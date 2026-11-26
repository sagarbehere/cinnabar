import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { screenTitle, viewEditor, editViewByMenu } from './support/landmarks';
import { atDefaultSize } from './support/text-size';
import { openViewByKey } from './support/screens';

// Today grouped by do date (today Sun 27 Sep): "Send invoice" on Thu 24 and "Pay property tax" on
// Sun 27 are both subtasks of Finances, so Finances appears in two day groups.
const rowsNamed = (page: Page, title: string) =>
  page.getByRole('treeitem').filter({ has: page.locator('.title', { hasText: new RegExp(`^${title}$`) }) });

async function todayByDoDate(page: Page) {
  await openViewByKey(page, 2);
  await expect(screenTitle(page)).toHaveText('Today');
  await editViewByMenu(page);
  const editor = viewEditor(page);
  await editor.getByRole('combobox', { name: 'Group by' }).selectOption('do_date');
  await editor.getByRole('button', { name: 'Save view' }).click();
  await expect(editor).toBeHidden();
}

test.describe('hierarchy in date-grouped views', () => {
  test('[FILT-14] [UI-43] [UI-54] in context mode a parent is repeated, dimmed, in each day group with its subtasks', async ({
    app: page,
  }) => {
    await todayByDoDate(page);
    const finances = rowsNamed(page, 'Finances');
    await expect(finances).toHaveCount(2);
    await expect(finances.nth(0)).toHaveClass(/dimmed/);
    await expect(finances.nth(1)).toHaveClass(/dimmed/);
    // Each copy is its own row: distinct DOM ids, and the cursor can sit on either.
    const ids = await page.getByRole('treeitem').evaluateAll((els) => els.map((e) => e.id));
    expect(new Set(ids).size).toBe(ids.length);
    await finances.nth(1).click();
    await expect(page.getByRole('tree')).toHaveAttribute(
      'aria-activedescendant',
      String(await finances.nth(1).getAttribute('id')),
    );
    // [UI-54] ADR 212's amendment of 2026-11-23, decision 16: the task is selected, tinted only in the copy clicked
    await expect(finances.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(finances.nth(0)).toHaveAttribute('aria-selected', 'false');
    // The keyboard walks every row once, in order.
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('tree')).toHaveAttribute(
      'aria-activedescendant',
      String(await finances.nth(1).getAttribute('id')),
    );

    // [UI-43] A dimmed row is quieter: regular weight, 14px, lighter checkbox.
    const style = await finances.nth(0).evaluate((row) => {
      const title = getComputedStyle(row.querySelector('.title')!);
      return {
        weight: title.fontWeight,
        size: getComputedStyle(row).fontSize,
        checkbox: getComputedStyle(row.querySelector('.checkbox')!).opacity,
      };
    });
    expect(style).toEqual({ weight: '400', size: `${atDefaultSize(14)}px`, checkbox: '0.75' }); // [UI-94]
  });

  test('[CMD-55] ADR 212’s amendment of 2026-11-23: ← folds the copy the cursor is on, the other copy stays open', async ({
    app: page,
  }) => {
    await todayByDoDate(page);
    const finances = rowsNamed(page, 'Finances');
    await finances.nth(1).click(); // Sun 27's copy, over "Pay property tax"
    await page.keyboard.press('ArrowLeft');
    await expect(rowsNamed(page, 'Pay property tax')).toHaveCount(0);
    await expect(rowsNamed(page, 'Send invoice')).toHaveCount(1); // Thu 24's copy still open
    await expect(finances.nth(0)).toHaveAttribute('aria-expanded', 'true');
    await expect(finances.nth(1)).toHaveAttribute('aria-expanded', 'false');
  });

  test('[FILT-15] a flat view shows no parents, only a "↳" hint naming the parent', async ({ app: page }) => {
    await todayByDoDate(page);
    await editViewByMenu(page);
    const editor = viewEditor(page);
    await editor.getByRole('combobox', { name: 'Hierarchy' }).selectOption({ label: 'Flat list' });
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(editor).toBeHidden();

    await expect(rowsNamed(page, 'Finances')).toHaveCount(0);
    await expect(page.locator('.row.dimmed')).toHaveCount(0);
    const invoice = rowsNamed(page, 'Send invoice');
    await expect(invoice.locator('.sub-hint')).toHaveAttribute('title', 'Subtask of Finances');
    await expect(invoice).toHaveAttribute('aria-description', 'Subtask of Finances');
    await expect(invoice).not.toContainText('Finances'); // no breadcrumb text
    // between the checkbox and the title, so its checkbox lines up with a row's that has none
    const box = async (r: typeof invoice, part: string) => (await r.locator(part).first().boundingBox())!;
    const [check, hint, title] = [
      await box(invoice, '.box'),
      await box(invoice, '.sub-hint'),
      await box(invoice, '.title'),
    ];
    expect(hint.x).toBeGreaterThanOrEqual(check.x + check.width);
    expect(title.x).toBeGreaterThanOrEqual(hint.x + hint.width);
  });
});
