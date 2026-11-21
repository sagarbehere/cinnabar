// [UI-90] What is being typed survives the app being hidden (ADR 175).
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { pageVisibility } from './support/page-life';
import { queueIdle } from './support/queue';
import { row, taskPane } from './support/rows';
import { entryRow } from './support/entry';

test.describe('the app hidden and shown', () => {
  test('[UI-90] a field being typed in is saved when the app is hidden, as leaving it would; the field keeps the focus', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').dblclick();
    const title = taskPane(page).getByRole('textbox', { name: 'Title' });
    await title.click();
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type('Send the invoice');
    await expect(row(page, 'Send the invoice')).toHaveCount(0); // typed, not yet saved

    await pageVisibility(page, 'hidden');
    await expect(row(page, 'Send the invoice')).toBeVisible();
    await pageVisibility(page, 'visible');
    await expect(title).toBeFocused();
    await expect(title).toHaveValue('Send the invoice');
    await page.keyboard.type(' today'); // typed after coming back: still the field's, saved when it is left (review F2 of 8d97d55)
    await page.keyboard.press('Tab');
    await expect(row(page, 'Send the invoice today')).toBeVisible();
  });
});

test.describe('typed text kept while the app is hidden', () => {
  test('[UI-90] a new task’s title being typed, and an open row edit, come back after the app was ended while hidden', async ({
    app: page,
    browserName,
  }) => {
    // The phone's sheet shares the entry row's field (`TaskList.vue`'s `entryText`): this covers it; the iPhone is checked by hand (ADR 174 decision 5).
    test.skip(
      browserName === 'webkit',
      'Playwright’s WebKit gives the page no lasting storage, so a reload keeps nothing (as sync-setup.spec.ts)',
    );
    await page.keyboard.press('n');
    await expect(entryRow(page)).toBeFocused();
    await page.keyboard.type('Buy milk');
    await pageVisibility(page, 'hidden');
    await queueIdle(page); // what was typed is written (its job in the queue) before the app goes, as a switch away leaves time for
    await page.reload(); // as iOS ends a hidden app: the next start is a fresh load
    await expect(entryRow(page)).toBeFocused();
    await expect(entryRow(page)).toHaveValue('Buy milk');
    await page.keyboard.press('Escape'); // given up: it isn't kept again
    await expect(entryRow(page)).toHaveCount(0);

    await row(page, 'Send invoice').click();
    await page.keyboard.press('Enter'); // the row editor ([UI-69])
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type('Send the invoice');
    await pageVisibility(page, 'hidden');
    await queueIdle(page);
    await page.reload();
    const editor = page.getByRole('tree').getByRole('combobox', { name: 'Title' });
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue('Send the invoice');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Send the invoice')).toBeVisible();
  });
});
