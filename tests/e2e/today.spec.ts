import { APP_OWN_CLOCK, expect, goToApp, test } from './support/fixtures';
import { enterTasks, filterBy } from './support/entry';
import { queueIdle } from './support/queue';
import { row } from './support/rows';
import { viewSubtitle } from './support/landmarks';

test.describe('today', () => {
  test('[DATA-03] with ?today=, a new task is created on that day, so “created = today” finds it (ADR 073)', async ({ app: page }) => {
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
});
