import type { Page } from '@playwright/test';
import { queueIdle } from './support/queue';
import { expect, goToApp, test } from './support/fixtures';
import { palette } from './support/entry';
import { mod } from './support/keys';
import { settings, sidebar, toast } from './support/landmarks';
import { lostGraceMs, pastLostGrace } from './support/timing';

// [UI-76] [UI-77] The sync status (ADR 143), by keyboard alone, on a new install: local only, then syncing through a
// port on this machine that nothing listens on, which reads as a relay out of reach once its wait has passed.
const RELAY = 'ws://127.0.0.1:9';
/** [UI-76] The lost connection's wait, shortened (`?lostGrace=`): the test checks the words after it, not its length (core's tests do). */
const LOST_GRACE = lostGraceMs(500);

const status = (page: Page, name: RegExp) => sidebar(page).getByRole('button', { name });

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
  test.describe('with the lost connection’s wait shortened', () => {
    test.use({ hooks: { lostGrace: LOST_GRACE } });

    test('[UI-76] [UI-77] local only; Sync status opens Settings → Sync; a relay out of reach says so, with the owner id to copy', async ({
      keyboardOnlyEmpty: page,
      browserName,
    }) => {
      // Playwright's WebKit can't be granted the clipboard; Chromium can, so it checks what was copied.
      if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await expect(status(page, /^Sync is off: this device keeps its data to itself\.$/)).toBeVisible();
      await expect(sidebar(page).getByText('Can’t reach relay')).toHaveCount(0);

      await palette(page, 'Sync status');
      await expect(settings(page).getByRole('button', { name: 'Sync', exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(settings(page).getByText('Sync is off')).toBeVisible();

      await syncThroughRelay(page);

      const lost = status(page, /^Can’t reach the relay since [\w ]*\d\d:\d\d, or it refused this account\.$/); // [UI-76] since when, a clock time (ADR 194), with its date here: `?today=` moves the day, not the engine's clock
      await expect(lost).toBeVisible({ timeout: pastLostGrace(LOST_GRACE) });
      await expect(lost).toHaveText('Can’t reach relay');
      await expect(
        settings(page).getByText(/^Can’t reach the relay since [\w ]*\d\d:\d\d, or it refused this account\.$/),
      ).toBeVisible();
      await expect(
        settings(page).getByText(
          'Check the relay’s address, and that its list of owners includes this account’s owner id.',
        ),
      ).toBeVisible();

      const ownerId = settings(page).getByText(/^[\w-]{22}$/);
      await expect(ownerId).toBeVisible();
      await page.keyboard.press(`${mod}+c`); // on Settings → Sync, with nothing selected
      await expect(toast(page)).toHaveText(/Owner id copied\./);
      if (browserName === 'chromium')
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await ownerId.textContent());
    });
  });

  test('[UI-77] a click on Copy copies the owner id; with text selected, the key copies that instead (ADR 144)', async ({
    app: page,
    browserName,
  }) => {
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

  test('[UI-78] [UI-79] Pause sync and Resume sync; the pause outlasts a reload; Remove sync asks, Esc keeps syncing, R removes it and forgets the relay', async ({
    keyboardOnlyEmpty: page,
    browserName,
  }) => {
    await syncThroughRelay(page);
    const syncOn = settings(page).getByRole('switch', { name: 'Sync on this device' });
    await expect(syncOn).toBeChecked();

    await palette(page, 'Pause sync');
    await expect(syncOn).not.toBeChecked();
    await expect(status(page, /^Sync is paused: changes made here are sent when you resume\.$/)).toHaveText(
      'Sync paused',
    );
    if (browserName === 'chromium') {
      // Playwright's WebKit gives the page no lasting storage (as sync-setup.spec.ts)
      await queueIdle(page); // written before the reload (the device name's FLAKY, 014ac68)
      await page.reload();
      await expect(page.getByRole('tree')).toBeFocused();
      await expect(status(page, /^Sync is paused/)).toBeVisible();
      await palette(page, 'Sync status');
    }
    await palette(page, 'Resume sync');
    await expect(syncOn).toBeChecked();

    await palette(page, 'Remove sync from this device');
    const question = page.getByRole('alertdialog', { name: 'Remove sync from this device?' });
    await expect(question.getByRole('button', { name: /Cancel/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question).toBeHidden();
    await expect(syncOn).toBeChecked();

    await palette(page, 'Remove sync from this device');
    await expect(question.getByRole('button', { name: /^Remove sync/ })).toBeVisible();
    await page.keyboard.press('r'); // its letter
    await expect(toast(page)).toHaveText(/Removed sync from this device\. Its data stays here\./);
    await expect(settings(page).getByText('Sync is off')).toBeVisible();
    await expect(settings(page).getByRole('button', { name: 'Set up sync…' })).toBeVisible();
    await expect(status(page, /^Sync is off/)).toBeVisible();
  });

  test('[UI-78] [DATA-13] a pause and a resume in one window: another window of the app follows them (ADR 167)', async ({
    app: page,
    browserName,
  }) => {
    test.skip(
      browserName !== 'chromium',
      'Playwright’s WebKit gives the page no lasting storage, so two tabs don’t share a database',
    );
    await syncThroughRelay(page);
    const other = await page.context().newPage();
    await goToApp(other); // the same account: the phrase the first tab kept
    const paused = status(other, /^Sync is paused: changes made here are sent when you resume\.$/);
    await expect(status(other, /^Sync is off/)).toHaveCount(0);
    await expect(paused).toHaveCount(0);
    await palette(page, 'Pause sync');
    await expect(paused).toHaveText('Sync paused');
    await palette(page, 'Resume sync');
    await expect(paused).toHaveCount(0);
    await other.close();
  });

  test('@phone [UI-88] [UI-80] on the phone, Add a device’s Copy says so inside the sheet, which stands where the toasts stand (D76)', async ({
    app: page,
    browserName,
  }) => {
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await syncThroughRelay(page);
    await palette(page, 'Add a device');
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: /^Show the code/ }).tap();
    await sheet.getByRole('button', { name: /^Copy/ }).tap();
    const shown = sheet.locator('.toast'); // the toast, inside the sheet: seen and pressed there
    await expect(shown).toBeVisible();
    if (browserName === 'chromium') await expect(shown).toHaveText(/Copied: paste it into Join on the other device\./); // WebKit refuses the test's clipboard
  });

  test('[UI-80] Add a device: the warning first; the code, then the words and back with W; Esc and Done close it', async ({
    keyboardOnlyEmpty: page,
    browserName,
  }) => {
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']); // Copy (ADR 149)
    await syncThroughRelay(page);
    await palette(page, 'Add a device');
    const dialog = page.getByRole('dialog', { name: 'Add a device' });
    await expect(dialog.getByRole('note')).toHaveText(/anyone who scans it can read and change all your data/);
    await expect(page.getByRole('img', { name: /QR code/ })).toHaveCount(0); // nothing secret before Show the code
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await palette(page, 'Add a device');
    await page.keyboard.press('Enter'); // Show the code
    const code = page.getByRole('dialog', { name: 'Scan with your other device' });
    await expect(code.getByRole('img', { name: /QR code/ })).toBeVisible();
    await expect(code.getByText(`with the relay ${RELAY}.`)).toBeVisible();
    await page.keyboard.press('w');
    const words = page
      .getByRole('dialog', { name: 'Your recovery phrase' })
      .getByRole('list', { name: 'Recovery phrase' })
      .getByRole('listitem');
    await expect(words).toHaveCount(24);
    await page.keyboard.press(`${mod}+c`); // [UI-80] ADR 149: Copy, from the words page too
    await expect(toast(page)).toHaveText(/Copied: paste it into Join on the other device\./);
    await page.keyboard.press('w');
    await expect(code.getByRole('img', { name: /QR code/ })).toBeVisible();
    await page.keyboard.press('Enter'); // Done
    await expect(code).toBeHidden();
    await expect(settings(page).getByRole('switch', { name: 'Sync on this device' })).toBeVisible();
  });

  test('[UI-80] Copy puts the code’s text on the clipboard (ADR 149)', async ({ app: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright’s WebKit can’t be granted the clipboard to read it back');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await syncThroughRelay(page);
    await palette(page, 'Add a device');
    await page.keyboard.press('Enter'); // Show the code
    await page.getByRole('button', { name: 'Copy' }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toMatch(/^cinnabar-join:1\?relay=ws%3A%2F%2F127\.0\.0\.1%3A9&phrase=([a-z]+\+){23}[a-z]+$/);
  });

  test('[UI-80] a selection of the shown words holds only the words, which Join reads (ADR 149)', async ({
    app: page,
  }) => {
    await syncThroughRelay(page);
    await palette(page, 'Add a device');
    await page.keyboard.press('Enter'); // Show the code
    await page.keyboard.press('w');
    await page.getByRole('list', { name: 'Recovery phrase' }).selectText();
    const selected = await page.evaluate(() => document.getSelection()?.toString() ?? '');
    expect(selected.trim().split(/\s+/)).toHaveLength(24);
    expect(selected).toMatch(/^[a-z\s]+$/); // no numbers
  });
});
