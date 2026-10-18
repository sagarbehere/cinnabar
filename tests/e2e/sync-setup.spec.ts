import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { settings, toast } from './support/landmarks';

// [UI-23] Setting sync up (ADR 139), by keyboard alone, on a new install. The relay is a port on this machine
// that nothing listens on: the address is kept and tried, and nothing syncs. What a reload must find again is
// checked where the page keeps its data: Playwright's WebKit gives it no lasting storage (as device-name.spec.ts).
const KEEPS_DATA = 'Playwright’s WebKit gives the page no lasting storage, so a reload loses the relay';
const RELAY = 'ws://127.0.0.1:9';
/** BIP-39's phrase for 32 zero bytes: an account no device here has opened. */
const OTHER_ACCOUNT = `${'abandon '.repeat(23)}art`;

const dialog = (page: Page) => page.getByRole('dialog');
const hint = (page: Page) => page.getByText('on another device? Join that account from');

async function setUpSync(page: Page) {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await page.keyboard.type('Set up sync');
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByRole('heading', { name: 'Set up sync' })).toBeVisible();
}

test.describe('setting sync up', () => {
  test('[UI-23] [SYNC-19] Sync this account: the relay, checked; the phrase with its warning and Copy; Esc goes back; then it syncs', async ({ keyboardOnlyEmpty: page, browserName }) => {
    // Playwright's WebKit can't be granted the clipboard; Chromium can, so it checks what was copied.
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await expect(hint(page)).toBeVisible(); // nothing here yet, and no sync
    await setUpSync(page);
    await expect(dialog(page).getByRole('radio', { name: /Sync this account/ })).toHaveAttribute('aria-checked', 'true');

    await page.keyboard.press('Enter');
    const relay = dialog(page).getByRole('textbox', { name: 'Relay' });
    await expect(relay).toBeFocused();
    await page.keyboard.type('sync.example.com');
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('alert')).toHaveText('A relay is an address such as wss://sync.example.com.');
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type(RELAY);
    await page.keyboard.press('Enter');

    const words = dialog(page).getByRole('list', { name: 'Recovery phrase' }).getByRole('listitem');
    await expect(words).toHaveCount(24);
    await expect(dialog(page).getByRole('note')).toHaveText(/only way back to your data/);
    await page.keyboard.press(`${mod}+c`);
    await expect(toast(page)).toHaveText(/Recovery phrase copied\./);
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe((await words.allTextContents()).map((w) => w.replace(/^\d+/, '')).join(' '));
    await page.keyboard.press('Escape'); // back to the relay, as typed
    await expect(relay).toHaveValue(RELAY);
    await page.keyboard.press('Enter');
    await expect(words).toHaveCount(24);
    await page.keyboard.press('Enter'); // Start syncing

    await expect(dialog(page)).toBeHidden(); // over Settings → Sync, which now shows the relay
    await expect(settings(page).getByRole('button', { name: 'Sync', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(settings(page).getByText(RELAY)).toBeVisible();
    if (browserName === 'webkit') return test.info().annotations.push({ type: 'skipped after the reload', description: KEEPS_DATA });
    await page.reload(); // kept on this device
    await expect(page.getByRole('tree')).toBeFocused();
    await page.keyboard.press(`${mod}+,`);
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page, 'Command palette');
    await page.keyboard.type('Set up sync');
    await expect(page.getByRole('option', { name: /Set up sync/ })).toHaveCount(0); // a device that syncs doesn't set it up again
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(hint(page)).toBeHidden();
  });

  test('[UI-23] [SYNC-21] Join, on a device that holds a task: it says so, exports first, refuses words that aren’t a phrase, then replaces the account', async ({ keyboardOnlyEmpty: page, browserName }) => {
    await page.keyboard.press(`${mod}+n`);
    await page.keyboard.type('Only on this device');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape'); // the entry row ends
    await expect(page.getByRole('treeitem', { name: /Only on this device/ })).toBeVisible();
    await expect(hint(page)).toBeHidden();

    await setUpSync(page);
    await page.keyboard.press('ArrowDown'); // the highlighted way is the one Enter takes
    await expect(dialog(page).getByRole('radio', { name: /Join an account/ })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('note')).toHaveText('This device holds 1 task. Joining replaces it with that account’s. Export it first to keep a copy.');
    const download = page.waitForEvent('download');
    await page.keyboard.press(`${mod}+e`);
    expect((await download).suggestedFilename()).toMatch(/\.json$/);

    await expect(dialog(page).getByRole('textbox', { name: 'Recovery phrase' })).toBeFocused();
    await page.keyboard.type('not a phrase');
    await page.keyboard.press('Tab');
    await page.keyboard.type(RELAY);
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('alert')).toHaveText('That isn’t a recovery phrase: type its words as the other device shows them.');
    const again = page.waitForEvent('download');
    await page.keyboard.press('Tab'); // to Export first: Enter presses the button with the focus, never Join and replace
    await expect(dialog(page).getByRole('button', { name: /Export first/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await again;
    await expect(dialog(page).getByRole('heading', { name: 'Join an account' })).toBeVisible();
    await page.keyboard.press('Shift+Tab'); // back to the relay

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type(OTHER_ACCOUNT.toUpperCase()); // any case
    await page.keyboard.press('Enter'); // Join and replace: the window reloads onto the joined account
    await expect(page.getByRole('tree')).toBeFocused();
    await expect(page.getByRole('treeitem', { name: /Only on this device/ })).toHaveCount(0);
    await expect(dialog(page)).toBeHidden();
    if (browserName === 'webkit') return test.info().annotations.push({ type: 'skipped after the reload', description: KEEPS_DATA });
    await page.reload(); // the joined account is the one kept
    await expect(page.getByRole('tree')).toBeFocused();
    await expect(page.getByRole('treeitem', { name: /Only on this device/ })).toHaveCount(0);
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page, 'Command palette');
    await page.keyboard.type('Set up sync');
    await expect(page.getByRole('option', { name: /Set up sync/ })).toHaveCount(0); // its relay is set in it
  });
});
