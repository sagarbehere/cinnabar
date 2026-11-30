// No key is held by something that isn't drawn (ADR 108): `P` is offered only while its property
// exists ([CMD-07]), a picker with nothing to show closes (Q18's bug: every key lost until a click),
// and an inline edit whose row leaves ends ([UI-69]).
import type { Page } from '@playwright/test';
import { APP, EMPTY_APP, expect, test, loadPage } from './support/fixtures';
import { syncedChange } from './support/device';
import { entryRow, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { row, taskPane } from './support/rows';
import { screenTitle, toast } from './support/landmarks';
import { openViewByKey } from './support/screens';

/** ⌘K opens the palette: the keys reach the list. */
async function keysWork(page: Page) {
  await page.keyboard.press(`${mod}+k`);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('[CMD-07] with no property for P (a new install), P does nothing and every key still works', async ({ page }) => {
  await loadPage(page, EMPTY_APP);
  await expect(screenTitle(page)).toHaveText('Today'); // started
  await openViewByKey(page, 1);
  await expect(screenTitle(page)).toHaveText('Inbox');
  await page.keyboard.press(`${mod}+n`);
  await expect(entryRow(page)).toBeFocused();
  await page.keyboard.type('One task');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await row(page, 'One task').click();
  await page.keyboard.press('p');
  await queueIdle(page);
  await expect(page.getByRole('dialog')).toHaveCount(0); // no picker
  await keysWork(page);
});

test('[CMD-07] a value picker whose property is deleted on another device closes, and the keys work', async ({
  page,
}) => {
  await loadPage(page, APP);
  await row(page, 'Send invoice').click();
  await page.keyboard.press('p');
  await pickerOpen(page, 'Priority');
  await syncedChange(page, { property: 'priority', values: { isDeleted: 1 } });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await keysWork(page);
  await page.keyboard.press('p'); // no property for P any more: nothing opens
  await queueIdle(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('[UI-69] a row edited while another device deletes its task: the edit ends, and the keys work', async ({
  page,
}) => {
  await loadPage(page, APP);
  await row(page, 'Send invoice').locator('.title').click();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tree').getByRole('combobox', { name: 'Title' })).toBeFocused();
  await syncedChange(page, { title: 'Send invoice', values: { isDeleted: 1, deleted_at: new Date().toISOString() } });
  await expect(row(page, 'Send invoice')).toHaveCount(0);
  await keysWork(page);
});

// [UI-53] OQ-21, review F1 of be2359a: notes typed in the pane while another device deletes the task: the pane goes and the
// text is dropped (the task is in the Trash), as the row editor's is; no save is tried, so no error says the task is gone.
test('[UI-53] notes typed in the pane while another device deletes the task: the pane goes, the text dropped, no error', async ({
  page,
}) => {
  await loadPage(page, APP);
  await row(page, 'Send invoice').dblclick();
  const notes = taskPane(page).getByRole('textbox', { name: 'Notes' });
  await notes.click();
  await notes.fill('Attach the timesheet');
  await syncedChange(page, { title: 'Send invoice', values: { isDeleted: 1, deleted_at: new Date().toISOString() } });
  await expect(taskPane(page)).toBeHidden();
  await queueIdle(page);
  await expect(page.getByText(/doesn’t exist/)).toHaveCount(0);
  await expect(toast(page)).not.toContainText('Edit notes'); // no save was made
  await keysWork(page);
});

// R-358: the same for a property's value typed in the pane: the pane's every field drops it, not the title and notes alone.
test('[UI-53] a property value typed in the pane while another device deletes the task: the pane goes, the value dropped, no error', async ({
  page,
}) => {
  await loadPage(page, APP);
  await row(page, 'Send invoice').dblclick();
  const estimate = taskPane(page).getByRole('textbox', { name: 'Estimate' });
  await estimate.click();
  await estimate.fill('45m');
  await syncedChange(page, { title: 'Send invoice', values: { isDeleted: 1, deleted_at: new Date().toISOString() } });
  await expect(taskPane(page)).toBeHidden();
  await queueIdle(page);
  await expect(page.getByText(/doesn’t exist/)).toHaveCount(0);
  await keysWork(page);
});
