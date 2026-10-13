// [CMD-51] Keys on each screen (ADR 102): Help and Settings take the keys that work anywhere, a
// Settings list takes ↑ ↓ J K from anywhere on its tab, and the view editor takes the keys that go
// elsewhere, asking first when it holds unsaved changes ([UI-67]).
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { activeTitle, row, taskPane } from './support/rows';

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Views' });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const help = (page: Page) => page.getByRole('region', { name: 'Help', exact: true });
const settings = (page: Page) => page.getByRole('region', { name: 'Settings' });
const editor = (page: Page) => page.getByRole('form', { name: 'Edit view' });
const question = (page: Page) => page.getByRole('alertdialog', { name: 'Unsaved changes' });
const palette = (page: Page) => page.getByRole('dialog');

async function editWithChanges(page: Page) {
  await page.keyboard.press('/'); // Today's editor, on the Text tab
  const text = editor(page).getByRole('textbox', { name: 'Filter text' });
  await expect(text).toBeFocused();
  await text.fill('open & #calls');
  await editor(page).locator('.eyebrow').click(); // the focus leaves the field
}

test.describe('keys on each screen', () => {
  test('[CMD-51] on Help and Settings, ⌘K opens the palette with no task selected, ? and ⌘1–9 work', async ({ app: page }) => {
    await page.keyboard.press('ArrowDown'); // a task is selected on the list
    await page.keyboard.press(`${mod}+k`);
    await expect(palette(page).getByRole('option', { name: /^Complete \/ reopen/ })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.keyboard.press('?');
    await expect(help(page).getByRole('heading', { level: 1 })).toHaveText('Keyboard shortcuts');
    await page.keyboard.press(`${mod}+k`);
    await expect(palette(page).getByRole('option', { name: /^Settings/ })).toBeVisible();
    await expect(palette(page).getByRole('option', { name: /^Complete \/ reopen/ })).toHaveCount(0); // the list's selection is hidden
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);
    await expect(help(page)).toBeVisible(); // Esc closed only the palette

    await page.keyboard.press(`${mod}+3`);
    await expect(heading(page)).toHaveText('Upcoming');

    await page.keyboard.press(`${mod}+,`);
    await expect(settings(page)).toBeVisible();
    await page.keyboard.press(`${mod}+2`);
    await expect(heading(page)).toHaveText('Today');
    await expect(settings(page)).toHaveCount(0);
    await page.keyboard.press(`${mod}+,`);
    await page.keyboard.press('?');
    await expect(help(page).getByRole('heading', { level: 1 })).toHaveText('Keyboard shortcuts');
  });

  test('[CMD-51] a task picked in the palette on Settings, Help or the Trash shows it on the list, with its details', async ({ app: page }) => {
    const trash = () => sidebar(page).getByRole('button', { name: /^Trash/ }).click();
    for (const open of [() => page.keyboard.press(`${mod}+,`), () => page.keyboard.press('?'), trash]) {
      await open();
      await page.keyboard.press(`${mod}+k`);
      await expect(palette(page).getByRole('combobox')).toBeFocused();
      await page.keyboard.type('Call electrician');
      await page.keyboard.press('Enter');
      await expect(settings(page).or(help(page)).or(page.getByRole('listbox', { name: 'Deleted tasks' }))).toHaveCount(0);
      await expect(taskPane(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Call electrician about the inverter');
    }
  });

  test('[CMD-51] ⌘Z on Settings undoes the last change', async ({ app: page }) => {
    await row(page, 'Call electrician about the inverter').click();
    await page.keyboard.press('x');
    await expect(row(page, 'Call electrician about the inverter')).toHaveCount(0);
    await page.keyboard.press(`${mod}+,`);
    await expect(settings(page)).toBeVisible();
    await page.keyboard.press(`${mod}+z`);
    await page.keyboard.press('Escape');
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
    await expect(page.getByRole('tree')).toBeFocused(); // Esc brought the list back, with the focus
  });

  test('[CMD-51] [UI-74] J K move a Settings list from anywhere on its tab; on Help, ↓ moves nothing', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+,`);
    await settings(page).getByRole('button', { name: 'Tags', exact: true }).click(); // the focus is on the tab's button
    const current = settings(page).getByRole('navigation', { name: 'Tags' }).locator('[aria-current="true"]');
    const tags = settings(page).getByRole('navigation', { name: 'Tags' }).locator('button.item');
    await expect(tags.nth(1)).toBeVisible(); // the list has loaded
    const [first, second] = await tags.evaluateAll((els) => els.map((e) => e.getAttribute('data-tag') as string));
    await expect(current).toContainText(first as string);
    await page.keyboard.press('j');
    await expect(current).toContainText(second as string);
    await page.keyboard.press('k');
    await expect(current).toContainText(first as string);

    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowDown');
    const selected = await activeTitle(page);
    await page.keyboard.press('?');
    await expect(help(page)).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('j');
    await page.keyboard.press('Escape');
    await expect(help(page)).toHaveCount(0);
    expect(await activeTitle(page)).toBe(selected);
  });

  test('[CMD-51] [UI-67] the view editor with changes asks before ⌘1–9, ⌘, and the footer’s Help; without changes ⌘3 goes at once', async ({ app: page }) => {
    await editWithChanges(page);
    await page.keyboard.press(`${mod}+3`);
    await expect(question(page)).toContainText('Discard your changes to “Today”?');
    await page.keyboard.press('Escape'); // Keep editing
    await expect(question(page)).toHaveCount(0);
    await expect(editor(page)).toBeVisible();

    await page.keyboard.press(`${mod}+,`);
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(settings(page)).toBeVisible();

    await page.keyboard.press('Escape');
    await editWithChanges(page);
    await sidebar(page).getByRole('button', { name: 'Help' }).click();
    await expect(question(page)).toBeVisible();
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(help(page)).toBeVisible();

    // The palette from the sidebar's Quick find: a view picked there asks too.
    await page.keyboard.press('Escape');
    await editWithChanges(page);
    await sidebar(page).getByRole('button', { name: /^Quick find/ }).click();
    await expect(palette(page).getByRole('combobox')).toBeFocused();
    await page.keyboard.type('Upcoming');
    await palette(page).getByRole('option', { name: /^Upcoming/ }).click();
    await expect(question(page)).toBeVisible();
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(heading(page)).toHaveText('Upcoming');

    await page.keyboard.press('/');
    await expect(editor(page)).toBeVisible();
    await editor(page).locator('.eyebrow').click();
    await page.keyboard.press(`${mod}+3`);
    await expect(editor(page)).toHaveCount(0);
    await expect(heading(page)).toHaveText('Upcoming');
  });

  test('[CMD-51] ⌘⏎ saves the view editor (ADR 102 decision 7)', async ({ app: page }) => {
    await page.keyboard.press('/');
    const text = editor(page).getByRole('textbox', { name: 'Filter text' });
    await expect(text).toBeFocused();
    await text.fill('open & #calls');
    await page.keyboard.press(`${mod}+Enter`);
    await expect(editor(page)).toHaveCount(0);
    await page.keyboard.press('/');
    await expect(editor(page).getByRole('textbox', { name: 'Filter text' })).toHaveValue('open & #calls');
  });
});
