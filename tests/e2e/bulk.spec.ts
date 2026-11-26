import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane as pane } from './support/rows';
import { screenTitle, toast } from './support/landmarks';
import { openViewByKey } from './support/screens';

const field = (page: Page, label: string) =>
  pane(page).locator('.field', { has: page.locator('.label', { hasText: new RegExp(`^${label}$`) }) });

async function selectTwo(page: Page) {
  await openViewByKey(page, 7); // All tasks: the tasks stay in view while we change them
  await expect(screenTitle(page)).toHaveText('All tasks');
  await row(page, 'Pay property tax').click();
  await row(page, 'Send invoice').click({ modifiers: [mod] });
}

test.describe('the pane for several tasks', () => {
  test('[UI-51] [UI-53] a Mixed field focused and left changes nothing', async ({ app: page }) => {
    await selectTwo(page);
    await page.getByRole('button', { name: '2 selected' }).click();
    const estimate = pane(page).getByRole('textbox', { name: 'Estimate' }); // 30m vs none
    await expect(estimate).toHaveAttribute('placeholder', 'Mixed');
    await estimate.click();
    await pane(page).getByRole('heading', { level: 2 }).click(); // leaves the field, its text still empty
    await expect(estimate).not.toBeFocused();
    await row(page, 'Send invoice').click();
    await expect(pane(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Send invoice');
    await expect(pane(page).getByRole('textbox', { name: 'Estimate' })).toHaveValue('30m');
  });

  test('[UI-49] [UI-51] "2 selected" opens the pane: shared values, Mixed where they differ, set for all at once', async ({
    app: page,
  }) => {
    await selectTwo(page);
    await page.getByRole('button', { name: '2 selected' }).click();
    await expect(pane(page)).toContainText('2 tasks selected');
    await expect(field(page, 'Do date')).toContainText('Mixed'); // Sun 27 vs Thu 24
    await expect(field(page, 'Tags')).toContainText('Mixed'); // #admin vs none

    await field(page, 'Do date').getByRole('button').click();
    await pickerOpen(page, 'Do date');
    await page.keyboard.type('oct 9');
    await page.keyboard.press('Enter');
    await expect(field(page, 'Do date')).toContainText('9 Oct');
    await expect(field(page, 'Do date')).not.toContainText('Mixed');

    // [CMD-25] Choosing #admin adds it where it's missing; the pane then shows it as shared.
    await field(page, 'Tags').getByRole('button').click();
    await pickerOpen(page, 'Tags');
    await page.keyboard.type('admin');
    await page.getByRole('option', { name: '#admin' }).click();
    await page.keyboard.press('Escape');
    await expect(field(page, 'Tags')).toHaveText(/#admin/);

    await pane(page).getByRole('button', { name: 'Complete 2 tasks' }).click();
    await expect(row(page, 'Send invoice').getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await expect(row(page, 'Pay property tax').getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    await expect(pane(page).getByRole('button', { name: 'Reopen 2 tasks' })).toBeVisible();
  });

  test('[UI-05] [UI-51] both panes word a field alike: the row its short label, the tooltip its label, an empty value "Add …" (ADR 068)', async ({
    app: page,
  }) => {
    await selectTwo(page);
    await page.getByRole('button', { name: '2 selected' }).click();
    await expect(field(page, 'Due').getByRole('button')).toHaveAttribute('title', /^Due date \(/);
    await expect(field(page, 'Deadline')).toContainText('Add deadline');

    await row(page, 'File receipts').dblclick(); // no dates of its own
    await expect(pane(page)).toContainText('Finances'); // its breadcrumb (the title is a text field)
    await expect(field(page, 'Do date')).toContainText('Add do date');
    await expect(field(page, 'Due').getByRole('button')).toHaveAttribute('title', /^Due date \(/);
  });

  test('[UI-05] [UI-51] both panes show dates alike: today with the star, a deadline in its colour (R-34)', async ({
    app: page,
  }) => {
    await selectTwo(page);
    await page.getByRole('button', { name: '2 selected' }).click();
    for (const [label, typed] of [
      ['Do date', 'today'],
      ['Deadline', 'oct 3'],
    ] as const) {
      await field(page, label).getByRole('button').click();
      await pickerOpen(page, label);
      await page.keyboard.type(typed);
      await page.keyboard.press('Enter');
    }
    await expect(field(page, 'Deadline')).toContainText('3 Oct'); // read once the writes show
    // What a date row draws: its text, whether the star shows, the value's colour.
    const look = (label: string) =>
      field(page, label)
        .getByRole('button')
        .evaluate((b) => {
          const value = [...b.querySelectorAll('span')].find((s) => /\d|Today/.test(s.textContent ?? ''));
          return {
            text: b.textContent?.trim(),
            star: b.querySelector('svg') !== null,
            colour: value ? getComputedStyle(value).color : null,
          };
        });
    const bulk = [await look('Do date'), await look('Deadline')];
    await row(page, 'Send invoice').click(); // [UI-55] just that task, once no second click comes; the open pane follows
    await expect(pane(page)).not.toContainText('2 tasks selected');
    await expect(field(page, 'Deadline')).toContainText('3 Oct');
    expect([await look('Do date'), await look('Deadline')]).toEqual(bulk);
    expect(bulk[0]).toMatchObject({ text: 'Today', star: true });
  });

  test('[UI-51] Space opens it from the keyboard, and Delete removes them all', async ({ app: page }) => {
    await selectTwo(page);
    await page.getByRole('tree').focus();
    await page.keyboard.press('Space');
    await expect(pane(page)).toContainText('2 tasks selected');
    await pane(page).getByRole('button', { name: 'Delete 2 tasks' }).click();
    await expect(toast(page)).toContainText('Deleted 2 tasks');
    await expect(row(page, 'Send invoice')).toHaveCount(0);
    await expect(pane(page)).toHaveCount(0); // [UI-48] its tasks left the list
  });
});
