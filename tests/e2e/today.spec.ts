import type { Page } from '@playwright/test';
import { APP_OWN_CLOCK, expect, goToApp, test } from './support/fixtures';
import { enterTasks, filterBy } from './support/entry';
import { queueIdle } from './support/queue';
import { row } from './support/rows';
import { viewSubtitle } from './support/landmarks';

/**
 * The app on its own clock, which Playwright's drives, at 09:29:30 on 27 Sep 2026 in the browser's local time,
 * and a task entered due at 09:30 that day.
 */
async function plumberDueAtHalfPast(page: Page) {
  await page.clock.install({ time: new Date('2026-09-27T09:29:30') });
  await goToApp(page, APP_OWN_CLOCK);
  await page.keyboard.press('n');
  await page.keyboard.type('Pay the plumber due today 9:30');
  await page.keyboard.press('Enter');
}

test.describe('today', () => {
  test('[DATA-03] with ?today=, a new task is created on that day, so “created = today” finds it (ADR 073)', async ({
    app: page,
  }) => {
    await enterTasks(page, ['Water the plants'], 'n'); // the fixture's today is Sun 27 Sep 2026, not the real date
    await filterBy(page, 'created = today');
    await expect(row(page, 'Water the plants')).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0); // the seed's tasks were created before
  });

  test('[DATA-03] past midnight, today moves on without any change to the data (ADR 073)', async ({ page }) => {
    // No ?today=: the app's own clock, which Playwright's clock drives (the browser's local time).
    await page.clock.install({ time: new Date('2026-09-27T23:58:00') });
    await goToApp(page, APP_OWN_CLOCK);
    const subtitle = viewSubtitle(page);
    await expect(subtitle).toContainText('Sunday, 27 September');
    // Past midnight, and past a minute's check, one check at a time: the new day's refresh runs on real time
    // (the database), so the fake clock waits for the queue rather than jump past its busy timers ([UI-92]).
    for (let minute = 0; minute < 3; minute++) {
      await page.clock.runFor(60_000);
      await queueIdle(page);
    }
    await expect(subtitle).toContainText('Monday, 28 September');
  });

  test('[UI-99] [UI-100] a due time today turns its chip red at the minute after it, with no change to the data', async ({
    page,
  }) => {
    await plumberDueAtHalfPast(page);
    const chip = row(page, 'Pay the plumber').locator('.chip', { hasText: 'Due 09:30' });
    await expect(chip).toBeVisible();
    await expect(chip).not.toHaveClass(/red/);
    await page.clock.runFor(60_000); // 09:30:30, its own minute
    await queueIdle(page);
    await expect(chip).not.toHaveClass(/red/);
    await page.clock.runFor(60_000); // 09:31:30
    await queueIdle(page);
    await expect(chip).toHaveClass(/red/);
  });

  test('[UI-100] [FILT-22] a list filtered by now follows the minute: a task due at 09:30 joins “due < now” at 09:31', async ({
    page,
  }) => {
    await plumberDueAtHalfPast(page);
    const task = row(page, 'Pay the plumber');
    await expect(task).toBeVisible();
    await expect(page.getByRole('tree')).toBeFocused(); // the list has the keys back, so F opens the quick filter (it was pressed into the closing entry row once)
    await filterBy(page, 'due < now');
    await expect(row(page, 'Send invoice')).toHaveCount(0); // the filter is applied: no due date, not listed
    await expect(task).toHaveCount(0);
    await page.clock.runFor(60_000); // 09:30:30: due now, not yet before now
    await queueIdle(page);
    await expect(task).toHaveCount(0);
    await page.clock.runFor(60_000); // 09:31:30
    await queueIdle(page);
    await expect(task).toBeVisible();
  });
});
