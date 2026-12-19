import type { Page } from '@playwright/test';
import { APP, expect, loadPage, test } from './support/fixtures';
import { arrowTo, row, taskPane } from './support/rows';
import { toast } from './support/landmarks';
import { queueIdle } from './support/queue';

// [UI-124] ADR 250 decision 18: a task's web address, `/task/<id>`, opens the app with the task shown as quick find shows
// it, the address bar then reading `/`; one in the Trash, or not on this device, says so. The fixture's dev hooks ride
// along in the query, as on every load of the app here. Each test loads the app twice, so Chromium only: Playwright's WebKit
// (the phone's too) gives the page no lasting storage, so a second load starts a new account; the phone's way of opening
// a task, and the selection mode it leaves, are `addresses.test.ts`'. The native `cinnabar://` address is the owner's
// check on a device.

/** Opens the app at a task's web address, the fixture's hooks kept; waits for its start and what it queued. */
async function openAddress(page: Page, id: string) {
  await loadPage(page, `/task/${encodeURIComponent(id)}${APP.slice(1)}`);
  await expect(page.getByRole('treeitem').first()).toBeVisible();
  await queueIdle(page);
}

const idOf = async (page: Page, title: string) => (await row(page, title).getAttribute('data-task')) ?? '';

test.describe('a task’s web address', () => {
  test.skip(({ browserName }) => browserName === 'webkit', 'Playwright’s WebKit keeps no data across loads');

  test('[UI-124] opens its task, selected with its details, and the address bar reads `/`', async ({
    keyboardOnly: page,
  }) => {
    const id = await idOf(page, 'Send invoice');
    await openAddress(page, id);
    await expect(page.locator('.row.selected')).toHaveText(/Send invoice/);
    await expect(taskPane(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Send invoice');
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('[UI-124] of a task in the Trash, and of one this device doesn’t hold: the words, nothing opened', async ({
    keyboardOnly: page,
  }) => {
    await arrowTo(page, 'Send invoice');
    const id = await idOf(page, 'Send invoice');
    await page.keyboard.press('Backspace'); // to the Trash
    await expect(row(page, 'Send invoice')).toHaveCount(0);
    await openAddress(page, id);
    await expect(toast(page)).toHaveText(/That task is in the Trash/);
    await openAddress(page, 'not-synced-here-yet000');
    await expect(toast(page)).toHaveText(/That task isn’t on this device: deleted for good, or not synced here yet/);
    expect(new URL(page.url()).pathname).toBe('/');
  });
});
