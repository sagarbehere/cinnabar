import type { Page } from '@playwright/test';
import { APP, expect, lingerMs, pickerOpen, row, test } from './support';

const bar = (page: Page) => page.getByRole('search', { name: 'Quick filter' });
const field = (page: Page) => bar(page).getByRole('textbox', { name: 'Quick filter' });
const subtitle = (page: Page) => page.locator('header .subtitle');
const electrician = 'Call electrician about the inverter';

test.describe('quick filter', () => {
  test('[UI-59] F opens it; a filter narrows the list and the count; Esc clears it', async ({ app: page }) => {
    await expect(subtitle(page)).toContainText('11 tasks');
    await page.keyboard.press('f');
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('#calls');
    await expect(row(page, electrician)).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0);
    await expect(subtitle(page)).toContainText('1 of 11 tasks');
    await expect(bar(page)).toContainText('1 of 11 tasks');
    await expect(page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: /^Today/ })).toContainText('11'); // the sidebar's count stays
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible();
    await expect(subtitle(page)).toContainText('11 tasks');
    await expect(subtitle(page)).not.toContainText(' of ');
  });

  test('[UI-59] plain words search titles; a half-typed filter keeps the last one and says why on hover', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Quick filter' }).click(); // the header's button
    await field(page).fill('INVOICE');
    await expect(bar(page)).toContainText('Titles containing “INVOICE”');
    await expect(row(page, 'Send invoice')).toBeVisible();
    await expect(row(page, electrician)).toHaveCount(0);
    await field(page).fill('invoice &');
    await expect(bar(page)).toContainText('Not a filter yet');
    await expect(bar(page).getByText('Not a filter yet')).toHaveAttribute('title', /^Expected /); // hovering says why
    await field(page).fill('colour = red');
    await expect(bar(page).getByText('Not a filter yet')).toHaveAttribute('title', 'Unknown field "colour".');
    await expect(row(page, 'Send invoice')).toBeVisible(); // still the last filter that parsed
    await expect(row(page, electrician)).toHaveCount(0);
  });

  test('[UI-59] ↓ moves into the list; leaving the view clears the quick filter', async ({ app: page }) => {
    await page.keyboard.press('f');
    await page.keyboard.type('#calls');
    await expect(row(page, 'Send invoice')).toHaveCount(0);
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('tree')).toBeFocused();
    await expect(page.locator('[role=treeitem][aria-selected=true]')).toHaveCount(1);
    await expect(page.locator('[role=treeitem][aria-selected=true]')).toContainText(/Home|Call electrician/); // a row of the narrowed list
    await page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: /^Upcoming/ }).click();
    await expect(bar(page)).toHaveCount(0);
    await page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: /^Today/ }).click();
    await expect(bar(page)).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible();
  });

  test('[UI-59] Save as view makes a new view of the view’s filter and the typed one', async ({ app: page }) => {
    await page.keyboard.press('f');
    await page.keyboard.type('#calls');
    await bar(page).getByRole('button', { name: 'Save as view' }).click();
    const editor = page.getByRole('form', { name: 'New view' });
    await expect(editor.getByRole('textbox', { name: 'View name' })).toHaveValue('Today · #calls');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await expect(editor.getByRole('textbox', { name: 'Filter text' })).toHaveValue(/do ≤ today.*#calls|do <= today.*#calls/);
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today · #calls');
    await expect(bar(page)).toHaveCount(0);
    await expect(row(page, electrician)).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0);
  });

  test('[UI-59] a task that stops matching the typed filter lingers, marked as hidden by it', async ({ page }) => {
    await page.goto(`${APP}&linger=${lingerMs(1500)}`);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await page.keyboard.press('f');
    await page.keyboard.type('#calls');
    await row(page, electrician).click();
    await page.keyboard.press('#');
    await pickerOpen(page, 'Tags');
    await page.keyboard.type('calls');
    await page.getByRole('option', { name: '#calls' }).click();
    await page.keyboard.press('Escape');
    await expect(row(page, electrician)).toContainText('hidden by the quick filter');
    await expect(row(page, electrician)).toHaveCount(0, { timeout: lingerMs(1500) + 5000 });
  });

  test('[UI-04] [VIEW-04] the pill only shows the filter; the view options button opens the editor', async ({ app: page }) => {
    const pill = page.getByTitle(/^Filter:/);
    await expect(pill).toBeVisible();
    await expect(page.getByRole('button', { name: /^open/ })).toHaveCount(0); // not a button
    await pill.click();
    await expect(page.getByRole('form', { name: 'Edit view' })).toHaveCount(0);
    await page.getByRole('button', { name: 'View options' }).click();
    await expect(page.getByRole('form', { name: 'Edit view' })).toBeVisible();
  });
});

test.describe('filter syntax sheet', () => {
  test('[UI-60] "Syntax" next to "Not a filter yet" opens the examples; choosing one puts it in the quick filter', async ({ app: page }) => {
    await page.keyboard.press('f');
    await page.keyboard.type('#calls');
    await expect(bar(page).getByRole('button', { name: 'Syntax' })).toHaveCount(0); // only while the text isn't a filter
    await field(page).fill('invoice &');
    await bar(page).getByRole('button', { name: 'Syntax' }).click();
    await pickerOpen(page, 'Filter syntax');
    await expect(page.getByRole('option', { name: /^do <= today/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^priority = P1/ })).toBeVisible(); // the fixture has Priority
    await page.keyboard.type('no do');
    await page.getByRole('option', { name: /^no do/ }).click();
    await expect(field(page)).toHaveValue('no do');
    await expect(field(page)).toBeFocused();
    await expect(bar(page)).not.toContainText('Not a filter yet');
  });

  test('[UI-60] the palette opens it too; a pattern is inserted for you to finish', async ({ app: page }) => {
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.type('Filter syntax');
    await page.keyboard.press('Enter');
    await pickerOpen(page, 'Filter syntax');
    await page.getByRole('option', { name: '#calls Tagged #calls' }).click();
    await expect(field(page)).toHaveValue('#calls');
    await expect(row(page, electrician)).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0);

    await bar(page).getByRole('button', { name: 'Close quick filter' }).click();
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.type('Filter syntax');
    await page.keyboard.press('Enter');
    await page.getByRole('option', { name: /^under:"…"/ }).click();
    await expect(field(page)).toHaveValue('under:"');
    await page.keyboard.type('Home"');
    await expect(row(page, electrician)).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0);
  });
});
