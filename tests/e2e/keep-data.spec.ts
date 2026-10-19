import type { Page } from '@playwright/test';
import { pickerOpen } from './support/entry';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { settings } from './support/landmarks';

// [UI-40] Keeping the data in a browser (ADR 148), by keyboard alone. Playwright's Chromium says no to every ask,
// silently, as Chrome does for a site it doesn't know; Playwright's WebKit gives the page no lasting storage, as a
// private window, where none of it shows ([UI-73]'s banner says it instead).

async function palette(page: Page, command: string) {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await page.keyboard.type(command);
  await page.keyboard.press('Enter');
}

/** Settings → Data: ⌘, then Tab to the section's tab and Enter (a button's Enter is a click, so these tests aren't `keyboardOnly`). */
async function openData(page: Page) {
  await page.keyboard.press(`${mod}+,`);
  const tab = settings(page).getByRole('button', { name: 'Data', exact: true });
  for (let i = 0; i < 20 && !(await tab.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

test.describe('keeping the data in this browser', () => {
  test('[UI-40] Settings → Data says it isn’t protected yet; Protect data in this browser asks, and says what the browser answered', async ({ app: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright’s WebKit gives the page no lasting storage: the next test');
    await openData(page);
    await expect(settings(page).getByText('Keep your data in this browser')).toBeVisible();
    await expect(settings(page).getByText('Not yet protected')).toBeVisible();
    await expect(settings(page).getByRole('button', { name: 'Protect it' })).toBeVisible();
    await expect(settings(page).getByText('Your browser may ask you to allow it.')).toBeVisible();

    await palette(page, 'Protect data in this browser');
    await expect(settings(page).getByText('The browser said no')).toBeVisible();
    await expect(settings(page).getByRole('button', { name: 'Ask again' })).toBeVisible();
    await expect(settings(page).getByText('Some browsers agree only for sites you use often or have installed as an app.')).toBeVisible();
  });

  test('[UI-40] Start syncing asks the browser, and the relay’s copy is named once it said no', async ({ app: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright’s WebKit gives the page no lasting storage: the next test');
    await palette(page, 'Set up sync');
    await page.keyboard.press('Enter'); // Sync this account
    await page.keyboard.type('ws://127.0.0.1:9');
    await page.keyboard.press('Enter'); // Continue
    await page.keyboard.press('Enter'); // Start syncing
    await expect(page.getByRole('dialog')).toBeHidden();
    await openData(page);
    await expect(settings(page).getByText('The browser said no')).toBeVisible();
    await expect(settings(page).getByText('Your synced tasks are also on your relay, so they come back when this device syncs again.')).toBeVisible();
  });

  test('[UI-40] a window that can’t store data shows none of it, and the palette doesn’t offer it', async ({ app: page, browserName }) => {
    test.skip(browserName !== 'webkit', 'only Playwright’s WebKit gives the page no lasting storage');
    await expect(page.getByText('This window can’t store data permanently: changes are lost when it closes.')).toBeVisible();
    await openData(page);
    await expect(settings(page).getByText('Keep your data in this browser')).toHaveCount(0);
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page, 'Command palette');
    await page.keyboard.type('Protect data');
    await expect(page.getByRole('option', { name: /Protect data in this browser/ })).toHaveCount(0);
  });
});
