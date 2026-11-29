import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { filterBy, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { openView } from './support/screens';

// [CMD-50] The side pane's ×, and "Close side pane" in the palette, close the pane and nothing else (ADR 101).

async function palette(page: Page, text: string) {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page);
  await page.keyboard.type(text);
}

test.describe('closing the side pane', () => {
  test('[CMD-50] the × closes a task’s details and leaves the quick filter and the selection as they were', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').dblclick();
    await expect(taskPane(page)).toBeVisible();
    await filterBy(page, 'invoice');
    await taskPane(page).getByRole('button', { name: 'Close details' }).click();
    await expect(taskPane(page)).toHaveCount(0);
    await expect(
      page.getByRole('search', { name: 'Quick filter' }).getByRole('textbox', { name: 'Quick filter' }),
    ).toHaveValue('invoice');
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
  });

  test('[CMD-50] "Close side pane" is in the palette only while a pane is open, and closes it', async ({
    app: page,
  }) => {
    await palette(page, 'Close side pane');
    await expect(page.getByRole('option', { name: /Close side pane/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await row(page, 'Send invoice').dblclick();
    await expect(taskPane(page)).toBeVisible();
    await palette(page, 'Close side pane');
    await page.keyboard.press('Enter');
    await expect(taskPane(page)).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
  });

  test('[CMD-50] Filter syntax’s × closes it, and the quick filter stays', async ({ app: page }) => {
    await filterBy(page, 'invoice &');
    const bar = page.getByRole('search', { name: 'Quick filter' });
    await bar.getByRole('button', { name: 'Syntax' }).click();
    const help = page.getByRole('complementary', { name: 'Help: Filter syntax' });
    await expect(help.getByRole('button', { name: 'Close help' })).toHaveAttribute('title', 'Close');
    await help.getByRole('button', { name: 'Close help' }).click();
    await expect(help).toHaveCount(0);
    await expect(bar.getByRole('textbox', { name: 'Quick filter' })).toHaveValue('invoice &');
  });

  test('[UI-119] another view closes a task’s details: a checkbox clicked there never shows them, a click only selects', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').dblclick();
    await expect(taskPane(page)).toBeVisible();
    await openView(page, 'All tasks');
    await expect(taskPane(page)).toHaveCount(0);
    // the pane shown for a single frame counts: watched as the page changes, not polled
    await page.evaluate(() => {
      const w = window as unknown as { paneSeen: boolean };
      w.paneSeen = false;
      new MutationObserver(() => {
        if (document.querySelector('[aria-label="Task details"]')) w.paneSeen = true;
      }).observe(document.body, { subtree: true, childList: true });
    });
    await row(page, 'Pay property tax').getByRole('checkbox').click();
    await expect(row(page, 'Pay property tax').getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await row(page, 'Send invoice').getByText('Send invoice', { exact: true }).click();
    await expect(row(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
    await expect(taskPane(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { paneSeen: boolean }).paneSeen)).toBe(false);
  });
});
