import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { entryOpen, newViewByText } from './support/entry';
import { mod } from './support/keys';
import { arrowTo, row, taskPane } from './support/rows';
import { screenTitle, toast } from './support/landmarks';
import { openViewByKey } from './support/screens';
import { pastCompleteLinger } from './support/timing';

// [CMD-63] [UI-122] [UI-123] [FILT-31] ADR 260: a task made a reminder with B, drawn as a bell, dismissed with X where a
// task is completed, in the Logbook dismissed, and a view filtered by kind making reminders.

const bell = (page: Page, title: string) => row(page, title).locator('[data-icon="bell"]');

test.describe('a reminder (ADR 260)', () => {
  test('[CMD-63] [UI-122] [UI-123] [UI-61] by keyboard: B makes a reminder, X dismisses it, the Logbook shows it dismissed, X undismisses', async ({
    keyboardOnly: page,
  }) => {
    await page.keyboard.press('n');
    await entryOpen(page);
    await page.keyboard.type('Dentist at four');
    await page.keyboard.press('Enter');
    await arrowTo(page, 'Dentist at four');

    await page.keyboard.press('b');
    await expect(toast(page)).toContainText('Kind → reminder');
    const box = row(page, 'Dentist at four').getByRole('checkbox', { name: 'Dismiss Dentist at four' });
    await expect(box).toHaveAttribute('aria-checked', 'false');
    await expect(bell(page, 'Dentist at four')).toBeVisible();

    // The palette names the toggle for both, with its key ([UI-61]); run from it, it makes the reminder a task again.
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('Make reminder or task');
    await expect(page.getByRole('option', { name: /Make reminder or task/ })).toContainText('B');
    await page.keyboard.press('Enter');
    await expect(toast(page)).toContainText('Kind → task');
    await expect(
      row(page, 'Dentist at four').getByRole('checkbox', { name: 'Complete Dentist at four' }),
    ).toBeVisible();
    await page.keyboard.press('b');
    await expect(box).toBeVisible();

    await page.keyboard.press('x');
    await expect(toast(page)).toContainText('Dismissed “Dentist at four”');
    await expect(row(page, 'Dentist at four')).toHaveCount(0, { timeout: pastCompleteLinger() });

    await openViewByKey(page, 6); // the Logbook
    await expect(screenTitle(page)).toHaveText('Logbook');
    const done = row(page, 'Dentist at four');
    await expect(done.getByRole('checkbox', { name: 'Dismiss Dentist at four' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(done).toHaveClass(/dismissed/);
    await expect(bell(page, 'Dentist at four')).toBeVisible();
    await arrowTo(page, 'Dentist at four');
    await page.keyboard.press('x');
    await expect(toast(page)).toContainText('Undismissed “Dentist at four”');
    await page.keyboard.press(`${mod}+z`);
    await expect(done.getByRole('checkbox', { name: 'Dismiss Dentist at four' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('[FILT-31] [UI-123] a view filtered by `kind = reminder` makes a reminder of a task added there; its pane’s Kind row says so', async ({
    app: page,
  }) => {
    await newViewByText(page, 'Reminders', 'open & kind = reminder');
    await expect(screenTitle(page)).toHaveText('Reminders');
    await page.keyboard.press('n');
    await entryOpen(page);
    await page.keyboard.type('School closes early');
    await page.keyboard.press('Enter');
    await expect(bell(page, 'School closes early')).toBeVisible();
    await row(page, 'School closes early').click();
    await page.keyboard.press('Space'); // the pane
    await expect(taskPane(page).getByRole('combobox', { name: 'Kind' })).toHaveValue('reminder');
    await taskPane(page).getByRole('combobox', { name: 'Kind' }).selectOption('task'); // [UI-123] the pane's row
    await expect(toast(page)).toContainText('Kind → task');
  });

  test('@phone [UI-123] ADR 173: the task’s screen’s Kind row makes a reminder by touch; its bell then dismisses it', async ({
    app: page,
  }) => {
    await row(page, 'Send invoice').tap();
    await taskPane(page).getByRole('combobox', { name: 'Kind' }).selectOption('reminder');
    await expect(taskPane(page).getByRole('checkbox', { name: 'Dismiss Send invoice' })).toBeVisible();
    await taskPane(page).getByRole('button', { name: 'Back' }).tap();
    await row(page, 'Send invoice').getByRole('checkbox', { name: 'Dismiss Send invoice' }).tap();
    await expect(toast(page)).toContainText('Dismissed “Send invoice”');
  });
});
