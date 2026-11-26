import type { Page } from '@playwright/test';
import { asInANativeApp, expect, openApp, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { joinAccount, openSyncSetup } from './support/sync';
import { settings, toast } from './support/landmarks';
import { JOIN_PASTE_NOTE, joinText, SCAN_FAILED, SCAN_UNAVAILABLE } from '../../packages/core/src/account';
import { qrModules } from '../../packages/ui/src/logic/qr';
import { openSettings } from './support/screens';

// [UI-23] Setting sync up (ADR 139), by keyboard alone, on a new install. The relay is a port on this machine
// that nothing listens on: the address is kept and tried, and nothing syncs. What a reload must find again is
// checked where the page keeps its data: Playwright's WebKit gives it no lasting storage (as device-name.spec.ts).
const KEEPS_DATA = 'Playwright’s WebKit gives the page no lasting storage, so a reload loses the relay';
const RELAY = 'ws://127.0.0.1:9';
/** BIP-39's phrase for 32 zero bytes: an account no device here has opened. */
const OTHER_ACCOUNT = `${'abandon '.repeat(23)}art`;

const dialog = (page: Page) => page.getByRole('dialog');
const hint = (page: Page) => page.getByText('on another device? Join that account from');

test.describe('setting sync up', () => {
  test('[UI-23] [SYNC-19] Sync this account: the relay, checked; the phrase with its warning and Copy; Esc goes back; then it syncs', async ({
    keyboardOnlyEmpty: page,
    browserName,
  }) => {
    // Playwright's WebKit can't be granted the clipboard; Chromium can, so it checks what was copied.
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await expect(hint(page)).toBeVisible(); // nothing here yet, and no sync
    await openSyncSetup(page);
    await expect(dialog(page).getByRole('radio', { name: /Sync this account/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );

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
    if (browserName === 'chromium')
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        (await words.allTextContents()).map((w) => w.replace(/^\d+/, '')).join(' '),
      );
    await page.keyboard.press('Escape'); // back to the relay, as typed
    await expect(relay).toHaveValue(RELAY);
    await page.keyboard.press('Enter');
    await expect(words).toHaveCount(24);
    await page.keyboard.press('Enter'); // Start syncing

    await expect(dialog(page)).toBeHidden(); // over Settings → Sync, which now shows the relay
    await expect(settings(page).getByRole('button', { name: 'Sync', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(settings(page).getByText(RELAY)).toBeVisible();
    if (browserName === 'webkit')
      return test.info().annotations.push({ type: 'skipped after the reload', description: KEEPS_DATA });
    await queueIdle(page); // written before the reload (the device name's FLAKY, 014ac68)
    await page.reload(); // kept on this device
    await expect(page.getByRole('tree')).toBeFocused();
    await openSettings(page, 'key');
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page, 'Command palette');
    await page.keyboard.type('Set up sync');
    await expect(page.getByRole('option', { name: /Set up sync/ })).toHaveCount(0); // a device that syncs doesn't set it up again
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(hint(page)).toBeHidden();
  });

  test('[UI-23] the text copied from Add a device, pasted into either field, fills both: its words and its relay (the owner, 2026-11-02)', async ({
    app: page,
  }) => {
    const relay = 'wss://sync.example.com';
    await openSyncSetup(page);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const phrase = dialog(page).getByRole('textbox', { name: 'Recovery phrase' });
    const relayField = dialog(page).getByRole('textbox', { name: 'Relay' });
    await expect(dialog(page).getByText(JOIN_PASTE_NOTE)).toBeVisible();
    for (const field of [relayField, phrase]) {
      await phrase.fill('');
      await relayField.fill('');
      await field.focus();
      await page.keyboard.insertText(joinText(OTHER_ACCOUNT, relay)); // a paste, as the browser types it
      await expect(phrase).toHaveValue(OTHER_ACCOUNT);
      await expect(relayField).toHaveValue(relay);
    }
  });

  test('[UI-23] Scan the code: a code from Add a device fills the phrase and the relay, and Join stays the person’s click; a camera refused says so (ADR 171)', async ({
    app: page,
  }) => {
    const relay = 'wss://sync.example.com';
    // The camera, as the scanner sees it: a canvas showing the code another device's Add a device draws ([UI-80]).
    const camera = (dark: boolean[][] | null) => {
      const getUserMedia = () => {
        if (!dark) return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
        const scale = 6;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = dark.length * scale;
        const context = canvas.getContext('2d');
        const draw = () => {
          if (!context) return;
          context.fillStyle = 'white';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.fillStyle = 'black';
          dark.forEach((row, y) => row.forEach((on, x) => on && context.fillRect(x * scale, y * scale, scale, scale)));
          requestAnimationFrame(draw); // a stream sends frames while its canvas is drawn
        };
        draw();
        return Promise.resolve(canvas.captureStream());
      };
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    };
    await page.evaluate(camera, qrModules(joinText(OTHER_ACCOUNT, relay)).dark);
    await openSyncSetup(page);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await dialog(page).getByRole('button', { name: 'Scan the code' }).click();
    await expect(dialog(page).getByRole('textbox', { name: 'Recovery phrase' })).toHaveValue(OTHER_ACCOUNT);
    await expect(dialog(page).getByRole('textbox', { name: 'Relay' })).toHaveValue(relay);
    await expect(dialog(page).getByRole('button', { name: /^Join/ })).toBeFocused(); // read, not joined
    await page.evaluate(camera, null);
    await dialog(page).getByRole('button', { name: 'Scan the code' }).click();
    await expect(dialog(page).getByText(SCAN_UNAVAILABLE)).toBeVisible();
    await expect(dialog(page).getByRole('textbox', { name: 'Recovery phrase' })).toHaveValue(OTHER_ACCOUNT); // the fields stay

    // The camera works but the read fails (the reader couldn't run): the scanner's own words, not the camera's (R-231).
    await page.evaluate(camera, qrModules(joinText(OTHER_ACCOUNT, relay)).dark);
    const getImageData = await page.evaluateHandle(() => CanvasRenderingContext2D.prototype.getImageData);
    await page.evaluate(
      () =>
        void (CanvasRenderingContext2D.prototype.getImageData = () => {
          throw new Error('the reader failed');
        }),
    );
    await dialog(page).getByRole('button', { name: 'Scan the code' }).click();
    await expect(dialog(page).getByText(SCAN_FAILED)).toBeVisible();
    await page.evaluate((original) => void (CanvasRenderingContext2D.prototype.getImageData = original), getImageData);

    // A camera that shows no code: Esc, Cancel, and Enter on a focused Cancel stop the scan, let the camera go and give the phrase field back;
    // Enter while it scans joins nothing (review F1, F5 of da3f013).
    const blank = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const stream = canvas.captureStream();
      (window as { scanStream?: MediaStream }).scanStream = stream;
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => Promise.resolve(stream) },
      });
    };
    const cameraLive = () =>
      page.evaluate(() =>
        (window as { scanStream?: MediaStream }).scanStream?.getTracks().some((t) => t.readyState === 'live'),
      );
    const picture = dialog(page).getByLabel('The camera’s picture');
    for (const leave of ['Escape', 'Cancel', 'Enter on Cancel'] as const) {
      await page.evaluate(blank);
      await dialog(page).getByRole('button', { name: 'Scan the code' }).click();
      await expect(picture).toBeVisible();
      await expect.poll(cameraLive).toBe(true);
      await page.evaluate(() => void ((window as { notReloaded?: boolean }).notReloaded = true)); // a join reloads the page, which clears this
      await page.keyboard.press('Enter');
      await queueIdle(page); // what Enter queued has run
      expect(await page.evaluate(() => (window as { notReloaded?: boolean }).notReloaded)).toBe(true);
      await expect(picture).toBeVisible(); // still scanning, nothing joined
      if (leave === 'Escape') await page.keyboard.press('Escape');
      else if (leave === 'Cancel') await dialog(page).getByRole('button', { name: 'Cancel' }).click();
      else {
        await dialog(page).getByRole('button', { name: 'Cancel' }).focus(); // a focused button keeps its own Enter (review F1 of b2c5802)
        await page.keyboard.press('Enter');
      }
      await expect(picture).toHaveCount(0);
      await expect.poll(cameraLive).toBe(false);
      await expect(dialog(page).getByRole('textbox', { name: 'Recovery phrase' })).toBeFocused();
    }
  });

  test('[UI-23] [SYNC-21] Join, on a device that holds a task: it says so, exports first, refuses words that aren’t a phrase, then replaces the account', async ({
    keyboardOnlyEmpty: page,
    browserName,
  }) => {
    await page.keyboard.press(`${mod}+n`);
    await page.keyboard.type('Only on this device');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape'); // the entry row ends
    await expect(page.getByRole('treeitem', { name: /Only on this device/ })).toBeVisible();
    await expect(hint(page)).toBeHidden();
    await queueIdle(page); // the Esc that ends the entry row runs at its turn: until then its field has the keys, and ⌘K would be typing ([CMD-28])

    await openSyncSetup(page);
    await page.keyboard.press('ArrowDown'); // the highlighted way is the one Enter takes
    await expect(dialog(page).getByRole('radio', { name: /Join an account/ })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('note')).toHaveText(
      'This device holds 1 task. Joining replaces it with that account’s. Export it first to keep a copy.',
    );
    const download = page.waitForEvent('download');
    await page.keyboard.press(`${mod}+e`);
    expect((await download).suggestedFilename()).toMatch(/\.json$/);

    await expect(dialog(page).getByRole('textbox', { name: 'Recovery phrase' })).toBeFocused();
    await page.keyboard.type('not a phrase');
    await page.keyboard.press('Tab');
    await page.keyboard.type(RELAY);
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'That isn’t a recovery phrase: type its words as the other device shows them.',
    );
    const again = page.waitForEvent('download');
    await page.keyboard.press('Tab'); // to Export first: Enter presses the button with the focus, never Join and replace
    await expect(dialog(page).getByRole('button', { name: /Export first/ })).toBeFocused();
    await expect(dialog(page).getByRole('button', { name: /Export first/ })).toHaveAttribute(
      'title',
      `Export first (${mod === 'Meta' ? '⌘E' : 'Ctrl+E'})`,
    ); // the dialog's key, shown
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
    if (browserName === 'webkit')
      return test.info().annotations.push({ type: 'skipped after the reload', description: KEEPS_DATA });
    await page.reload(); // the joined account is the one kept
    await expect(page.getByRole('tree')).toBeFocused();
    await expect(page.getByRole('treeitem', { name: /Only on this device/ })).toHaveCount(0);
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page, 'Command palette');
    await page.keyboard.type('Set up sync');
    await expect(page.getByRole('option', { name: /Set up sync/ })).toHaveCount(0); // its relay is set in it
  });

  test('[UI-23] [SYNC-17] Join in a native app’s one-tab worker (no SharedWorker): the window reloads onto the joined account (B-74)', async ({
    page,
  }) => {
    await asInANativeApp(page);
    await openApp(page, { empty: true });
    await joinAccount(page, OTHER_ACCOUNT, RELAY);
  });
});
