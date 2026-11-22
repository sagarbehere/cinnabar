import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pinAsView } from './support/entry';
import { mod } from './support/keys';
import { row } from './support/rows';
import { shownKeys } from './support/shown-keys';
import { screenTitle, settings, sidebar, toast, viewEditor } from './support/landmarks';

async function pin(page: Page, title: string) {
  await pinAsView(page, title, 'Admin');
  await sidebar(page)
    .getByRole('button', { name: /^Today/ })
    .click();
}

async function openViews(page: Page) {
  await sidebar(page).getByRole('button', { name: 'Settings' }).click();
  await settings(page).getByRole('button', { name: 'Views', exact: true }).click();
}

const list = (page: Page) => settings(page).getByRole('navigation', { name: 'Views' });
const panel = (page: Page) => settings(page).getByRole('region', { name: 'View', exact: true });
const item = (page: Page, name: string) => list(page).getByRole('button', { name: new RegExp(`^${name}`) });

test.describe('Settings → Views', () => {
  test('[UI-58] a list of every view by name, and a panel for the selected one', async ({ app: page }) => {
    await openViews(page);
    await expect(list(page)).toContainText('Views you make appear here');
    const first = list(page).locator('[aria-current="true"]');
    const opened = await first.innerText(); // the first view: a built-in one, with none of your own yet
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.getByRole('tree')).toBeFocused(); // [CMD-51] ADR 165: the × runs Esc's command, and the list takes the keys again
    await pin(page, 'Send invoice');
    await pin(page, 'Pay property tax');
    await openViews(page);
    await expect(list(page).locator('.section')).toHaveText(['Yours', 'Built-in']); // like Properties ([PROP-19])
    await expect(list(page).locator('.group-row')).toHaveText([`Admin${shownKeys('Mod+8')}–9`]); // each sidebar group an item, its ⌘ numbers (ADR 218)
    await expect(list(page)).not.toContainText('open · under'); // names only: the filter is in the panel
    await expect(list(page)).not.toContainText('Views you make appear here');

    // [UI-74] The view selected there before is still listed, so it stays selected; choosing another shows it.
    await expect(first).toHaveText(opened);
    await item(page, 'Send invoice').click();
    await expect(item(page, 'Send invoice')).toHaveAttribute('aria-current', 'true');
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Send invoice');
    await expect(panel(page)).toContainText('Your view');
    await expect(panel(page)).toContainText('open · under:"Send invoice"');
    await expect(panel(page)).toContainText(shownKeys('Mod+8')); // its ⌘ number ([CMD-45], ADR 068)
    await expect(panel(page).getByRole('button', { name: /^Move view to sidebar group…: Admin/ })).toHaveText('Admin'); // its group (ADR 218)
    await expect(panel(page).getByText('Reset view')).toHaveCount(0); // only built-in views reset

    // ↓ moves the selection; a built-in view shows its ⌘ number and can be reset ([VIEW-02]).
    await item(page, 'Send invoice').focus();
    await page.keyboard.press('ArrowDown');
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Pay property tax');
    await item(page, 'Today').click();
    await expect(panel(page)).toContainText('Built-in view');
    await expect(panel(page)).toContainText(shownKeys('Mod+2'));
    await expect(panel(page).getByRole('button', { name: 'Reset…' })).toBeVisible();

    // Unpinning keeps the view listed, marked; the switch puts it back.
    await item(page, 'Send invoice').click();
    const toggle = panel(page).getByRole('switch', { name: 'Send invoice in sidebar' });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(sidebar(page).getByRole('button', { name: /^Send invoice/ })).toHaveCount(0);
    await expect(item(page, 'Send invoice')).toContainText('not in sidebar');
    await toggle.click();
    await expect(sidebar(page).getByRole('button', { name: /^Send invoice/ })).toBeVisible();
    await expect(item(page, 'Send invoice')).not.toContainText('not in sidebar');
  });

  test('[UI-58] Edit view… and New view come back to Settings → Views; Delete asks once more, and Undo brings it back', async ({
    app: page,
  }) => {
    await pin(page, 'Send invoice');
    await openViews(page);
    await item(page, 'Send invoice').click();
    await panel(page).getByRole('button', { name: 'Edit view…' }).click();
    const editor = viewEditor(page);
    await expect(editor.getByRole('textbox', { name: 'View name' })).toHaveValue('Send invoice');
    await editor.getByRole('button', { name: 'Cancel' }).click();
    // Back in Settings → Views, not the list, with the view still selected; the same after Save.
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Send invoice');
    await panel(page).getByRole('button', { name: 'Edit view…' }).click();
    await editor.getByRole('textbox', { name: 'View name' }).fill('Send invoices');
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Send invoices');
    await expect(item(page, 'Send invoices')).toHaveAttribute('aria-current', 'true');
    // "New view" comes back too, with the new view selected; Esc cancels back here as well.
    const fresh = viewEditor(page, 'new');
    await list(page).getByRole('button', { name: 'New view' }).click();
    await expect(fresh.getByRole('textbox', { name: 'View name' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Send invoices');
    await list(page).getByRole('button', { name: 'New view' }).click();
    await fresh.getByRole('textbox', { name: 'View name' }).fill('Calls');
    await fresh.getByRole('tab', { name: 'Text' }).click();
    await fresh.getByRole('textbox', { name: 'Filter text' }).fill('open & #calls');
    await fresh.getByRole('button', { name: 'Save view' }).click();
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Calls');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(screenTitle(page)).toHaveText('Calls'); // the list behind shows it

    await openViews(page);
    await item(page, 'Send invoices').click();
    await panel(page).getByRole('button', { name: 'Delete…' }).click();
    await expect(sidebar(page).getByRole('button', { name: /^Send invoices/ })).toBeVisible(); // not yet
    await panel(page).getByRole('button', { name: 'Delete Send invoices' }).click();
    await expect(item(page, 'Send invoices')).toHaveCount(0);
    await expect(sidebar(page).getByRole('button', { name: /^Send invoices/ })).toHaveCount(0);
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Calls'); // the first view left
    await expect(item(page, 'Calls')).toHaveAttribute('aria-current', 'true'); // [UI-58] the panel and the list agree (2026-10-01 Q16)
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(item(page, 'Send invoices')).toBeVisible();
  });

  test('[UI-58] Reset restores a built-in view’s filter, after asking once more', async ({ app: page }) => {
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click();
    await page.keyboard.press('/');
    const editor = viewEditor(page);
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & do > today & #work');
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(page.getByTitle(/^Filter:/)).toHaveAttribute('title', /#work/);
    await openViews(page);
    await item(page, 'Upcoming').click();
    await expect(panel(page)).toContainText('#work');
    await panel(page).getByRole('button', { name: 'Reset…' }).click();
    await panel(page).getByRole('button', { name: 'Reset Upcoming' }).click();
    await expect(panel(page)).not.toContainText('#work');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.getByTitle(/^Filter:/)).not.toHaveAttribute('title', /#work/);
  });

  test('[VIEW-02] a built-in view can be deleted (its tasks stay) and Restore brings it back', async ({
    app: page,
  }) => {
    const inboxLink = sidebar(page).getByRole('button', { name: /^Inbox/ });
    await inboxLink.click({ button: 'right' });
    await page.getByRole('menu', { name: 'View actions' }).getByRole('menuitem', { name: 'Delete view' }).click();
    await expect(inboxLink).toHaveCount(0);
    await expect(screenTitle(page)).not.toHaveText('Inbox'); // another view is shown
    // Its tasks aren't deleted: an Inbox capture still shows in Anytime.
    await sidebar(page)
      .getByRole('button', { name: /^Anytime/ })
      .click();
    await expect(row(page, 'Buy printer paper')).toBeVisible();

    await openViews(page);
    await expect(item(page, 'Inbox')).toHaveCount(0);
    await list(page).getByRole('button', { name: '↺ Restore built-in views' }).click();
    await expect(item(page, 'Inbox')).toBeVisible();
    await expect(inboxLink).toBeVisible();
  });
});

test('[UI-58] [CMD-62] [DATA-67] a sidebar group made, renamed, filled and deleted in Settings → Views; Undo brings it back', async ({
  app: page,
}) => {
  await pin(page, 'Send invoice');
  await openViews(page);
  const groupPanel = settings(page).getByRole('region', { name: 'Sidebar group' });
  await list(page).getByRole('textbox', { name: 'New sidebar group' }).fill('Areas');
  await page.keyboard.press('Enter');
  await expect(groupPanel.getByRole('heading', { level: 2 })).toHaveText('Areas'); // made, and selected
  await expect(groupPanel).toContainText('No views yet.');
  await groupPanel.getByRole('textbox', { name: 'Sidebar group name' }).fill('Home');
  await page.keyboard.press('Enter');
  await expect(groupPanel.getByRole('heading', { level: 2 })).toHaveText('Home');

  await item(page, 'Send invoice').click();
  await panel(page)
    .getByRole('button', { name: /^Move view to sidebar group…/ })
    .click();
  await page.keyboard.type('Home');
  await page.keyboard.press('Enter');
  await expect(list(page).locator('.group-row')).toHaveText(['Admin', `Home${shownKeys('Mod+8')}`]);

  await item(page, 'Home').click();
  await groupPanel.getByRole('button', { name: 'Delete sidebar group' }).click(); // asks nothing
  await expect(list(page).locator('.group-row')).toHaveText(['Admin']);
  await expect(list(page).locator('.sub')).toHaveText(['Saved views']);
  await expect(item(page, 'Send invoice')).toHaveAttribute('aria-current', 'true'); // [UI-74] the next item: its first view
  await page.keyboard.press(`${mod}+z`);
  await expect(list(page).locator('.group-row')).toHaveText(['Admin', `Home${shownKeys('Mod+8')}`]);
});

test('[UI-58] [CMD-62] ⌥↑ ⌥↓ move the selected view in Settings → Views; the palette’s New sidebar group focuses its field once', async ({
  app: page,
}) => {
  await pin(page, 'Send invoice');
  await pin(page, 'Pay property tax');
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.type('New sidebar group');
  await page.keyboard.press('Enter');
  const field = list(page).getByRole('textbox', { name: 'New sidebar group' });
  await expect(field).toBeFocused(); // asked for

  await item(page, 'Pay property tax').click();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(list(page).locator('.in-group')).toHaveText([/^Pay property tax/, /^Send invoice/]);
  await expect(item(page, 'Pay property tax')).toHaveAttribute('aria-current', 'true'); // it stays selected
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'Send invoice')).toHaveAttribute('aria-current', 'true');
  await expect(field).not.toBeFocused(); // the request was spent: ↑ ↓ stay the list's
  await page.keyboard.press(`${mod}+z`);
  await expect(list(page).locator('.in-group')).toHaveText([/^Send invoice/, /^Pay property tax/]);
});

test('[UI-64] the Settings tabs stay in place whichever section is open', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+,`);
  await expect(screenTitle(settings(page))).toHaveText('Settings');
  const tabs = page.getByRole('navigation', { name: 'Settings sections' });
  const where = async () => (await tabs.getByRole('button', { name: 'General' }).boundingBox())?.x;
  const first = await where();
  for (const name of ['Views', 'Properties', 'Tags', 'Data', 'Sync', 'General']) {
    await tabs.getByRole('button', { name }).click();
    await expect(tabs.getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
    expect(await where(), name).toBe(first);
  }
});
