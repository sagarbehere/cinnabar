import type { Page } from '@playwright/test';
import { APP, expect, pickerOpen, row, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const subtitle = (page: Page) => page.locator('header.header .subtitle');

test.describe('creating, deleting and selecting by keyboard', () => {
  test('[CMD-22] N adds a task right below the selected one, at the same level', async ({ app: page }) => {
    await row(page, 'Call electrician about the inverter').click();
    await page.keyboard.press('n');
    await pickerOpen(page, 'New task');
    await page.keyboard.type('Buy fuses');
    await page.keyboard.press('Enter');
    const fuses = row(page, 'Buy fuses');
    await expect(fuses).toBeVisible();
    await expect(fuses).toHaveAttribute('aria-level', '2'); // a sibling, under Home
    const titles = await page.locator('[role=treeitem] .title').allTextContents();
    expect(titles.indexOf('Buy fuses')).toBe(titles.indexOf('Call electrician about the inverter') + 1);
  });

  test('[CMD-19] a new subtask opens its collapsed parent', async ({ app: page }) => {
    const home = row(page, 'Home');
    await home.click();
    await page.keyboard.press('ArrowLeft'); // collapse
    await expect(row(page, 'Renew car insurance')).toHaveCount(0);
    await page.keyboard.press('Shift+N');
    await pickerOpen(page, 'New subtask');
    await page.keyboard.type('Fix the gate');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Fix the gate')).toBeVisible();
    await expect(row(page, 'Renew car insurance')).toBeVisible();
  });

  test('[CMD-23] ⌫ deletes the selection and its subtasks; Undo brings them back', async ({ app: page }) => {
    await row(page, 'Home').click();
    await page.keyboard.press('Backspace');
    await expect(page.getByRole('status')).toContainText(/Deleted “Home” and \d+ subtasks/);
    await expect(row(page, 'Call electrician about the inverter')).toHaveCount(0);
    await page.keyboard.press(`${mod}+z`);
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
  });

  test('[CMD-24] [UI-49] ⌘A selects all, the header counts them, and Esc clears after closing the pane', async ({ page }) => {
    await page.goto(APP);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await row(page, 'Send invoice').dblclick();
    await expect(page.getByLabel('Task details')).toBeVisible();
    await page.getByRole('tree').focus();
    await page.keyboard.press(`${mod}+a`);
    const total = await page.getByRole('treeitem').count();
    await expect(subtitle(page)).toContainText(`· ${total} selected`);
    await page.keyboard.press('Escape'); // first the pane…
    await expect(page.getByLabel('Task details')).toHaveCount(0);
    await expect(subtitle(page)).toContainText('selected');
    await page.keyboard.press('Escape'); // …then the selection
    await expect(subtitle(page)).not.toContainText('selected');
    await expect(page.locator('[role=treeitem][aria-selected=true]')).toHaveCount(0);
  });
});
