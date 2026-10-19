import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { settings, sidebar, toast } from './support/landmarks';
import { pastLostGrace } from './support/timing';

// [UI-76] [UI-77] The sync status (ADR 143), by keyboard alone, on a new install: local only, then syncing through a
// port on this machine that nothing listens on, which reads as a relay out of reach once its wait has passed.
const RELAY = 'ws://127.0.0.1:9';

const status = (page: Page, name: RegExp) => sidebar(page).getByRole('button', { name });

async function palette(page: Page, command: string) {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await page.keyboard.type(command);
  await page.keyboard.press('Enter');
}

/** Sync this account through `RELAY`, by keyboard: the dialog's first way, the relay, then the phrase's *Start syncing*. */
async function syncThroughRelay(page: Page) {
  await palette(page, 'Set up sync');
  await page.keyboard.press('Enter'); // Sync this account
  await page.keyboard.type(RELAY);
  await page.keyboard.press('Enter'); // Continue
  await page.keyboard.press('Enter'); // Start syncing
  await expect(page.getByRole('dialog')).toBeHidden();
}

test.describe('the sync status', () => {
  test('[UI-76] [UI-77] local only; Sync status opens Settings → Sync; a relay out of reach says so, with the owner id to copy', async ({ keyboardOnlyEmpty: page, browserName }) => {
    // Playwright's WebKit can't be granted the clipboard; Chromium can, so it checks what was copied.
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await expect(status(page, /^Sync is off: this device keeps its data to itself\.$/)).toBeVisible();
    await expect(sidebar(page).getByText('Can’t reach relay')).toHaveCount(0);

    await palette(page, 'Sync status');
    await expect(settings(page).getByRole('button', { name: 'Sync', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(settings(page).getByText('Sync is off')).toBeVisible();

    await syncThroughRelay(page);

    const lost = status(page, /^Can’t reach the relay, or it refused this account\./);
    await expect(lost).toBeVisible({ timeout: pastLostGrace() });
    await expect(lost).toHaveText('Can’t reach relay');
    await expect(settings(page).getByText('Can’t reach the relay, or it refused this account.')).toBeVisible();
    await expect(settings(page).getByText('Check the relay’s address, and that its list of owners includes this account’s owner id.')).toBeVisible();

    const ownerId = settings(page).getByText(/^[\w-]{22}$/);
    await expect(ownerId).toBeVisible();
    await page.keyboard.press(`${mod}+c`); // on Settings → Sync, with nothing selected
    await expect(toast(page)).toHaveText(/Owner id copied\./);
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await ownerId.textContent());
  });

  test('[UI-77] a click on Copy copies the owner id; with text selected, the key copies that instead (ADR 144)', async ({ app: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright’s WebKit can’t be granted the clipboard to read it back');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await syncThroughRelay(page);

    const ownerId = settings(page).getByText(/^[\w-]{22}$/);
    await settings(page).getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(toast(page)).toHaveText(/Owner id copied\./);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await ownerId.textContent());

    await settings(page).getByText(RELAY, { exact: true }).selectText();
    await page.keyboard.press(`${mod}+c`);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(RELAY);
  });
});
