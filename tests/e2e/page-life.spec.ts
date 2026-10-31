// [UI-90] What is being typed survives the app being hidden (ADR 175).
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { pageVisibility } from './support/page-life';
import { row, taskPane } from './support/rows';

test.describe('the app hidden and shown', () => {
  test('[UI-90] a field being typed in is saved when the app is hidden, as leaving it would; the field keeps the focus', async ({ app: page }) => {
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
