// [UI-53] A refresh (here, a simulated synced change, [SYNC-03]) arriving while the user is in the
// middle of something: each test checks that what the user was doing survives.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { queueIdle } from './support/queue';
import { syncedChange } from './support/device';
import { entryOpen, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane as pane } from './support/rows';
import { settings, viewEditor, screenTitle } from './support/landmarks';


/** A synced change to the very task being edited (another device sets its time of day). */
const syncedEditOf = (page: Page, title: string) => syncedChange(page, { title, values: { do_time: '09:00' } });

test.describe('a refresh while in the middle of something', () => {
  test('[UI-53] detail pane title being typed', async ({ app: page }) => {
    await row(page, 'Send invoice').dblclick();
    const title = pane(page).getByRole('textbox', { name: 'Title' });
    await title.click();
    await title.fill('Send invoice to Acme');
    await syncedEditOf(page, 'Send invoice');
    await expect(title).toHaveValue('Send invoice to Acme');
  });

  test('[UI-53] detail pane notes being typed', async ({ app: page }) => {
    await row(page, 'Send invoice').dblclick();
    const notes = pane(page).getByRole('textbox', { name: 'Notes' });
    await notes.click();
    await notes.fill('Attach the timesheet');
    await syncedEditOf(page, 'Send invoice');
    await expect(notes).toHaveValue('Attach the timesheet');
  });

  test('[UI-53] a text property being typed in the pane', async ({ app: page }) => {
    await page.keyboard.press(`${mod}+7`);
    await expect(screenTitle(page)).toHaveText('All tasks'); // its row, not the last view's: the switch is queued, and ends that one's selection
    await row(page, 'File receipts').dblclick();
    const waiting = pane(page).getByRole('textbox', { name: 'Waiting on' });
    await waiting.click();
    await waiting.fill('Accountant and bank');
    await syncedEditOf(page, 'File receipts');
    await expect(waiting).toHaveValue('Accountant and bank');
  });

  test('[UI-53] inline rename being typed', async ({ app: page }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('Enter');
    const input = page.getByRole('tree').getByRole('combobox', { name: 'Title' });
    await input.fill('Send the invoice');
    await syncedEditOf(page, 'Send invoice');
    await expect(input).toHaveValue('Send the invoice');
  });

  test('[UI-53] entry row text being typed', async ({ app: page }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('n');
    const input = await entryOpen(page);
    await page.keyboard.type('Call the bank');
    await syncedChange(page);
    await expect(input).toHaveValue('Call the bank');
    await expect(input).toBeFocused();
  });

  test('[UI-53] a picker with a typed query', async ({ app: page }) => {
    await row(page, 'Send invoice').click();
    await page.keyboard.press('d');
    await pickerOpen(page, 'Do date');
    await page.keyboard.type('next fri');
    await syncedChange(page);
    await expect(page.getByRole('combobox', { name: 'Do date' })).toHaveValue('next fri');
  });

  test('[UI-53] the right-click menu', async ({ app: page }) => {
    await row(page, 'Send invoice').click({ button: 'right' });
    await syncedChange(page);
    await expect(page.getByRole('menu', { name: 'Task actions' })).toBeVisible();
  });

  test('[UI-53] a selection of several and the pane for them', async ({ app: page }) => {
    await row(page, 'Pay property tax').click();
    await row(page, 'Send invoice').click({ modifiers: ['Shift'] });
    await page.getByRole('button', { name: '2 selected' }).click();
    await syncedChange(page);
    await expect(pane(page)).toContainText('2 tasks selected');
  });

  test('[UI-53] view editor: name and filter being typed', async ({ app: page }) => {
    await page.getByRole('button', { name: 'New view' }).click();
    const editor = viewEditor(page, 'new');
    await expect(editor.getByRole('textbox', { name: 'View name' })).toBeFocused();
    await page.keyboard.type('Errands');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await editor.getByRole('textbox', { name: 'Filter text' }).fill('open & #err');
    await syncedChange(page);
    await expect(editor.getByRole('textbox', { name: 'Filter text' })).toHaveValue('open & #err');
    await expect(editor.getByRole('textbox', { name: 'View name' })).toHaveValue('Errands');
  });

  test('[UI-53] a property option label being typed in Settings', async ({ app: page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const screen = settings(page);
    await screen.getByRole('button', { name: 'Properties' }).click();
    await screen.getByRole('navigation', { name: 'Properties' }).getByRole('button', { name: /Energy/ }).click();
    const edit = screen.getByRole('region', { name: 'Edit property' });
    const option = edit.getByRole('textbox', { name: 'Option 1' });
    await option.click();
    await option.fill('very high');
    await syncedChange(page);
    await expect(option).toHaveValue('very high');
    await option.press('Enter');
    await queueIdle(page); // saved and shown again, so only the field itself can bring the label back
    await option.fill('');
    await option.blur();
    await expect(option).toHaveValue('very high'); // [PROP-02] an empty label isn't one: the saved label comes back
  });
});
