import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { arrowTo, row } from './support/rows';
import { toast } from './support/landmarks';
import { queueIdle } from './support/queue';

// [CMD-64] ADR 144 Amendment 1: *Copy link*, a command that copies. WebKit (Safari, the Mac app's webview) lets a page write
// the clipboard only while the key or click that asked is handled, which Playwright's WebKit doesn't enforce; so each write
// is recorded with the event being handled as it was made (`window.event`: none once that event's dispatch has ended, as
// when the copy waits for the queue), and must be the key's. Chromium, granted the clipboard, checks what was copied.

/** Records every clipboard write the page makes from now on, with the event being handled then, if any. */
const recordCopies = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __copies: { text: string; during: string | null }[] };
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    w.__copies = [];
    navigator.clipboard.writeText = (text: string) => {
      w.__copies.push({ text, during: window.event?.type ?? null });
      return write(text);
    };
  });
const copies = (page: Page) =>
  page.evaluate(() => (window as unknown as { __copies: { text: string; during: string | null }[] }).__copies);

test.describe('Copy link', () => {
  test('[CMD-64] by its key and from the palette: the clipboard written while the key is handled, the app’s address of the selected task', async ({
    keyboardOnly: page,
    browserName,
  }) => {
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await recordCopies(page);
    await arrowTo(page, 'Send invoice');
    const address = `cinnabar://task/${await row(page, 'Send invoice').getAttribute('data-task')}`;

    await page.keyboard.press('Alt+c');
    await expect(toast(page)).toHaveText(/Link copied/);
    expect(await copies(page)).toEqual([{ text: address, during: 'keydown' }]);
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);

    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('Copy link');
    await expect(page.getByRole('option', { name: /Copy link/ })).toContainText(/⌥C|Alt\+C/);
    await page.keyboard.press('Enter'); // the pick, by its key
    await queueIdle(page);
    await expect(toast(page)).toHaveText(/Link copied/);
    expect(await copies(page)).toEqual([
      { text: address, during: 'keydown' },
      { text: address, during: expect.any(String) }, // the list's select, which Enter's keydown dispatches
    ]);
  });
});
