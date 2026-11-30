import type { Page } from '@playwright/test';
import { APP, expect, test, loadPage } from './support/fixtures';
import { enterTasks, entryOpen, entryRow } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { toast, viewActions, viewSubtitle } from './support/landmarks';

const titles = (page: Page) => page.locator('[role=treeitem] .title').allTextContents();

test.describe('creating, deleting and selecting by keyboard', () => {
  test('[CMD-22] N adds a task right below the selected one, at the same level', async ({ app: page }) => {
    await row(page, 'Call electrician about the inverter').click();
    await enterTasks(page, ['Buy fuses'], 'n');
    const fuses = row(page, 'Buy fuses');
    await expect(fuses).toHaveAttribute('aria-level', '2'); // a sibling, under Home
    const all = await titles(page);
    expect(all.indexOf('Buy fuses')).toBe(all.indexOf('Call electrician about the inverter') + 1);
  });

  test('[CMD-19] a new subtask opens its collapsed parent', async ({ app: page }) => {
    const home = row(page, 'Home');
    await home.click();
    await page.keyboard.press('ArrowLeft'); // collapse
    await expect(row(page, 'Renew car insurance')).toHaveCount(0);
    await enterTasks(page, ['Fix the gate'], 'Shift+N');
    await expect(row(page, 'Renew car insurance')).toBeVisible();
  });

  test('[CMD-55] ⇧← collapses every task of the view, the selection on its nearest parent shown; ⇧→ expands them', async ({
    app: page,
  }) => {
    await row(page, 'Call electrician about the inverter').click();
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(row(page, 'Call electrician about the inverter')).toHaveCount(0);
    await expect(row(page, 'Home')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
  });

  test('[UI-04] [CMD-55] the header’s “⋯” holds the view’s menu: Edit view… first, then Collapse all and Expand all, which act on the view', async ({
    app: page,
  }) => {
    await viewActions(page).click();
    const items = page.getByRole('menu', { name: 'View actions' }).getByRole('menuitem');
    await expect(items.first()).toHaveText(/^Edit view…/);
    await items.filter({ hasText: /^Collapse all/ }).click();
    await expect(row(page, 'Call electrician about the inverter')).toHaveCount(0);
    await viewActions(page).click();
    await page
      .getByRole('menu', { name: 'View actions' })
      .getByRole('menuitem', { name: /^Expand all/ })
      .click();
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
  });

  test('[CMD-27] [UI-52] entry is continuous: Enter for the next, Tab and ⇧Tab for the level, and the selection stays', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Shift+N');
    const input = await entryOpen(page);
    await expect(input).toHaveAttribute('placeholder', 'New subtask');
    await enterTasks(page, ['Scan receipts', 'Tab Attach the PDF', 'Shift+Tab Email the accountant']);
    await expect(row(page, 'Scan receipts')).toHaveAttribute('aria-level', '3'); // Finances › Send invoice › …
    await expect(row(page, 'Attach the PDF')).toHaveAttribute('aria-level', '4');
    await expect(row(page, 'Email the accountant')).toHaveAttribute('aria-level', '3');
    const all = await titles(page);
    expect(all.slice(all.indexOf('Send invoice') + 1, all.indexOf('Send invoice') + 4)).toEqual([
      'Scan receipts',
      'Attach the PDF',
      'Email the accountant',
    ]);
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true'); // where it started
  });

  test('[CMD-27] Enter on an empty row ends the entry; a click elsewhere keeps what was typed', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('n');
    await entryOpen(page);
    await page.keyboard.press('Enter');
    await expect(entryRow(page)).toHaveCount(0);

    await page.keyboard.press('n');
    await entryOpen(page);
    await page.keyboard.type('Half typed');
    await row(page, 'Home').click();
    await expect(entryRow(page)).toHaveCount(0);
    await expect(row(page, 'Half typed')).toBeVisible();
  });

  test('[CMD-23] ⌫ deletes the selection and its subtasks; Undo brings them back', async ({ app: page }) => {
    await row(page, 'Home').click();
    await page.keyboard.press('Backspace');
    await expect(toast(page)).toContainText(/Deleted “Home” and \d+ subtasks/);
    await expect(row(page, 'Call electrician about the inverter')).toHaveCount(0);
    await page.keyboard.press(`${mod}+z`);
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
  });

  test('[CMD-24] [UI-49] ⌘A selects all, the header counts them, and Esc clears after closing the pane', async ({
    page,
  }) => {
    await loadPage(page, APP);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await row(page, 'Send invoice').dblclick();
    await expect(taskPane(page)).toBeVisible();
    await page.getByRole('tree').focus();
    await page.keyboard.press(`${mod}+a`);
    const total = await page.getByRole('treeitem').count();
    await expect(viewSubtitle(page)).toContainText(`· ${total} selected`);
    await page.keyboard.press('Escape'); // first the pane…
    await expect(taskPane(page)).toHaveCount(0);
    await expect(viewSubtitle(page)).toContainText('selected');
    await page.keyboard.press('Escape'); // …then the selection
    await expect(viewSubtitle(page)).not.toContainText('selected');
    await expect(page.locator('[role=treeitem][aria-selected=true]')).toHaveCount(0);
  });
});
