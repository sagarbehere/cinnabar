import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { shownKeys } from './support/shown-keys';

// Keys are written the way this platform writes them (⌫ and ⌘ on macOS, Backspace and Ctrl elsewhere).
const k = shownKeys;
const titled = (page: Page, title: string) => page.locator(`[title="${title.replace(/"/g, '\\"')}"]`);

test.describe('key hints', () => {
  test('[UI-61] the list, header and sidebar show each control’s key in its tooltip', async ({ app: page }) => {
    await expect(row(page, 'Send invoice').getByRole('checkbox')).toHaveAttribute('title', `Complete (${k('X')})`);
    await expect(page.locator('.chevron').first()).toHaveAttribute('title', new RegExp(`^(Collapse \\(${k('ArrowLeft')}\\)|Expand \\(${k('ArrowRight')}\\))$`));
    await expect(page.getByRole('button', { name: 'Quick filter' })).toHaveAttribute('title', `Quick filter (${k('F')})`);
    await expect(page.getByRole('button', { name: 'View options' })).toHaveAttribute('title', 'View options'); // view.edit has no key (Q13)
    await expect(page.getByRole('button', { name: 'New task' })).toHaveAttribute('title', `New task (${k('Mod+N')})`);
    const sidebar = page.getByRole('complementary', { name: 'Views' });
    await expect(sidebar.getByRole('button', { name: 'Help' })).toHaveAttribute('title', 'Help'); // [UI-62] help.open has no key
    await expect(sidebar.getByRole('button', { name: 'Settings' })).toHaveAttribute('title', `Settings (${k('Mod+,')})`);
    await expect(sidebar.getByRole('button', { name: /Quick find/ })).toHaveAttribute('title', `Quick find (${k('Mod+K')})`);
    await expect(sidebar.getByRole('button', { name: /^Inbox/ })).toHaveAttribute('title', `Inbox (${k('Mod+1')})`);
    await expect(sidebar.getByRole('button', { name: /^Today/ })).toHaveAttribute('title', `Today (${k('Mod+2')})`);
  });

  test('[UI-61] the detail pane, the bulk panel and the toast show keys too', async ({ app: page }) => {
    await row(page, 'Send invoice').dblclick();
    const pane = taskPane(page);
    for (const hint of [`Do date (${k('D')})`, `Due date (${k('Shift+D')})`, `Deadline (${k('Shift+L')})`, `Tags (${k('#')})`, `Priority (${k('P')})`, 'Close']) {
      await expect(pane.locator(`[title="${hint}"]`), hint).toHaveCount(1);
    }
    await pane.getByRole('button', { name: 'Close details' }).click();

    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await page.keyboard.press('Space');
    const bulk = page.getByRole('complementary', { name: 'Task details' });
    await expect(bulk.getByRole('button', { name: /^Complete \d+ tasks/ })).toHaveAttribute('title', `Complete (${k('X')})`);
    await expect(bulk.getByRole('button', { name: 'Move to…' })).toHaveAttribute('title', `Move to… (${k('M')})`);
    await expect(bulk.getByRole('button', { name: /^Delete \d+ tasks/ })).toHaveAttribute('title', `Delete tasks (${k('Backspace')})`);
    await bulk.getByRole('button', { name: /^Delete \d+ tasks/ }).click();
    await expect(page.getByRole('status').getByRole('button', { name: 'Undo' })).toHaveAttribute('title', `Undo (${k('Mod+Z')})`);
  });

  test('[UI-61] the palette shows "Delete task" with its key; the editor and closing buttons show theirs', async ({ app: page }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.type('Delete task');
    await expect(page.getByRole('option', { name: /^Delete task/ })).toContainText(k('Backspace'));
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'View options' }).click();
    const editor = page.getByRole('form', { name: 'Edit view' });
    await expect(editor.getByRole('button', { name: 'Save view' })).toHaveAttribute('title', `Save view (${k('Mod+Enter')})`);
    await expect(editor.getByRole('button', { name: 'Cancel' })).toHaveAttribute('title', `Cancel (${k('Escape')})`);
    await editor.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: 'Settings' }).click();
    await expect(titled(page, `Close settings (${k('Escape')})`)).toHaveCount(1);
  });

  test('[UI-61] a control runs the command its tooltip names: View options opens the editor on its Builder tab, Help the Help screen', async ({ app: page }) => {
    await page.getByRole('button', { name: 'View options' }).click(); // view.edit, not `/` (the filter as text)
    const editor = page.getByRole('form', { name: 'Edit view' });
    await expect(editor.getByRole('tab', { name: 'Builder' })).toHaveAttribute('aria-selected', 'true');
    await editor.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: 'Help' }).click();
    await expect(page.getByRole('region', { name: /Help/ }).getByRole('heading', { level: 1 })).toHaveText('Creating tasks'); // the first page, not `?`'s Keyboard shortcuts
  });
});
