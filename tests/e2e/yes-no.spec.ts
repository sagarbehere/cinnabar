// [PROP-21] A yes/no reads and sets the same way everywhere (ADR 071): bugs 1 and 2 of the 2026-10-01 decisions.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { storedTask } from './support/device';
import { pickerOpen } from './support/entry';
import { row, taskPane } from './support/rows';

/** "Renew car insurance" is Urgent in the fixture. */
const urgent = async (page: Page) => (await storedTask(page, 'Renew car insurance'))?.props.urgent ?? null;

test('[PROP-21] the detail pane ticks a yes, and unticking saves no', async ({ app: page }) => {
  await row(page, 'Renew car insurance').dblclick();
  const box = taskPane(page).getByRole('checkbox', { name: 'Urgent' });
  await expect(box).toBeChecked(); // bug 1: a yes showed unticked
  await box.click(); // the box moves once the write is read back (`takeCheckboxTap`), so not Playwright's `uncheck()`, which wants it at once
  await expect.poll(() => urgent(page)).toBe(false);
  await expect(box).not.toBeChecked();
});

test('[PROP-21] the property picker offers Yes, No and Clear for a yes/no, and sets it', async ({ app: page }) => {
  await row(page, 'Renew car insurance').click();
  await page.keyboard.press('.');
  await pickerOpen(page, 'Set a property');
  await page.keyboard.type('urgent');
  await page.keyboard.press('Enter');
  await pickerOpen(page, 'Urgent');
  await expect(page.getByRole('option')).toHaveText(['Yes', 'No', 'Clear']);
  await page.getByRole('option', { name: 'No' }).click(); // bug 2: no yes/no could be set from the picker
  await expect.poll(() => urgent(page)).toBe(false);
});
