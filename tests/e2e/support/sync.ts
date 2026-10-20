// Setting sync up through the Set up sync dialog ([UI-23], ADR 139), by keyboard: the steps a person takes.
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { pickerOpen } from './entry';
import { mod } from './keys';

const dialog = (page: Page) => page.getByRole('dialog');

/** Opens Set up sync from the palette. */
export async function openSyncSetup(page: Page): Promise<void> {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await page.keyboard.type('Set up sync');
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByRole('heading', { name: 'Set up sync' })).toBeVisible();
}

/** Syncs this device's account through `relay` ("Sync this account"); returns its recovery phrase as shown. */
export async function syncThisAccount(page: Page, relay: string): Promise<string> {
  await openSyncSetup(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type(relay);
  await page.keyboard.press('Enter');
  const words = dialog(page).getByRole('list', { name: 'Recovery phrase' }).getByRole('listitem');
  await expect(words).toHaveCount(24);
  const phrase = (await words.allTextContents()).map((w) => w.replace(/^\d+/, '')).join(' ');
  await page.keyboard.press('Enter'); // Start syncing
  await expect(dialog(page)).toBeHidden();
  return phrase;
}

/** Joins the account of `phrase` through `relay` on a device that holds no task; the window reloads onto it. */
export async function joinAccount(page: Page, phrase: string, relay: string): Promise<void> {
  await openSyncSetup(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByRole('textbox', { name: 'Recovery phrase' })).toBeFocused();
  await page.keyboard.type(phrase);
  await page.keyboard.press('Tab');
  await page.keyboard.type(relay);
  await page.keyboard.press('Enter'); // Join and replace
  await expect(page.getByRole('tree')).toBeFocused();
  await expect(dialog(page)).toBeHidden();
}
