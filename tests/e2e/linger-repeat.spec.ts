// [UI-46] [UI-17] The owner's sequence: edits that take a task out of the view linger every time,
// not only the first (two "Set do date" in a row once looked like "nothing changed"), and a task
// leaving a date group stays under its heading while it counts down.
import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support/fixtures';
import { pickerOpen } from './support/entry';
import { row, taskPane as pane } from './support/rows';
import { pastClickGuard, LONG_LINGER, pastCountdown, WATCHED_LINGER } from './support/timing';
import { screenTitle } from './support/landmarks';
import { openViewByKey } from './support/screens';

const LINGER = WATCHED_LINGER; // its helper checks `leaving`, the ring and the pane while each countdown runs (R-311, review F2 of 8596c8c)

/** Opens the task's pane, sets the do date with the given option, and checks it lingers, then leaves. */
async function setWhenAndLinger(page: Page, title: string, option: RegExp) {
  const task = row(page, title);
  await page.waitForTimeout(pastClickGuard()); // [CMD-33] ADR 242: a click right after the last one left is ignored
  await task.dblclick();
  await pane(page).locator('.field', { hasText: 'Do date' }).getByRole('button').click();
  await pickerOpen(page, 'Do date');
  await page.getByRole('option', { name: option }).click();
  await expect(task).toHaveClass(/leaving/); // lingers, marked with where it goes
  await expect(task.locator('.countdown')).toBeVisible();
  await expect(pane(page)).toBeVisible(); // the pane stays while it counts down
  await expect(task).toHaveCount(0, { timeout: pastCountdown(LINGER) }); // then it leaves…
  await expect(pane(page)).toHaveCount(0); // …and the pane with it ([UI-48])
}

test('[UI-46] [UI-17] edits linger every time: Anytime → Upcoming → clear → Anytime again', async ({ page }) => {
  await openApp(page, { linger: LINGER });
  await openViewByKey(page, 4);
  await expect(screenTitle(page)).toHaveText('Anytime');
  await setWhenAndLinger(page, 'Clean up photo library', /Tomorrow/);

  await openViewByKey(page, 3);
  await expect(screenTitle(page)).toHaveText('Upcoming');
  await setWhenAndLinger(page, 'Clean up photo library', /Clear/);

  await openViewByKey(page, 4);
  await expect(screenTitle(page)).toHaveText('Anytime');
  await setWhenAndLinger(page, 'File receipts', /Tomorrow/);
  await setWhenAndLinger(page, 'Clean up photo library', /Tomorrow/);
});

test('[UI-17] a task whose date is cleared in Upcoming stays under its day heading while it counts down', async ({
  page,
}) => {
  await openApp(page, { linger: LONG_LINGER }); // checks while it counts down, no wait for it to end
  await openViewByKey(page, 3);
  await expect(screenTitle(page)).toHaveText('Upcoming');
  const headingAbove = (title: string) =>
    page.evaluate((t) => {
      const slots = [...document.querySelectorAll('[role=tree] .slot')].sort(
        (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
      );
      let heading = '';
      for (const s of slots) {
        const h = (s.querySelector('.heading .group-title') ?? s.querySelector('.heading'))?.textContent?.trim(); // a group's label, not its count
        if (h) heading = h;
        if (s.querySelector('.title')?.textContent?.trim() === t) return heading;
      }
      return null;
    }, title);
  await expect(row(page, 'Service the water purifier')).toBeVisible();
  const before = await headingAbove('Service the water purifier');
  await row(page, 'Service the water purifier').dblclick();
  await pane(page).locator('.field', { hasText: 'Do date' }).getByRole('button').click();
  await pickerOpen(page, 'Do date');
  await page.getByRole('option', { name: /Clear/ }).click();
  await expect(row(page, 'Service the water purifier')).toHaveClass(/leaving/);
  await expect.poll(() => headingAbove('Service the water purifier')).toBe(before);
});
