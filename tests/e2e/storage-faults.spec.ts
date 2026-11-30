// [UI-73] Where storage errors show (ADR 052): a banner that keeps the list usable, or a screen only
// when there is no database to use, which clears itself when another version closes. Each message is
// found by its text: in WebKit the "can't store data permanently" banner shows too.
import type { Page } from '@playwright/test';
import { expect, goToApp, test } from './support/fixtures';
import { storageFault } from './support/device';
import { row, pointerAway } from './support/rows';
import { enterTasks } from './support/entry';
import { APP_DISPLAY_NAME as APP_NAME } from '../../packages/core/src/app-info';
import { FAULT_LOG } from '../../apps/app/src/fault-log';

const RUNTIME = `Something went wrong saving your data. Recent changes may not be saved. Quit and reopen ${APP_NAME}.`;
const OTHER_VERSION = `Another version of ${APP_NAME} has this data open. Close it to continue.`;
const NEWER = `Your data needs a newer version of ${APP_NAME}.`;
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

test.describe('when storage fails', () => {
  test('[UI-73] a storage error while running shows a banner; the list stays and still works', async ({
    app: page,
  }) => {
    await storageFault(page, 'runtime');
    await expect(alert(page, RUNTIME)).toBeVisible();
    await storageFault(page, null); // Evolu clearing its error doesn't hide it: it stays until restart
    await expect(alert(page, RUNTIME)).toBeVisible();
    const task = row(page, 'Call electrician about the inverter');
    await task.getByRole('checkbox').click(); // still usable
    await pointerAway(page); // ADR 241: a held row leaves once the pointer does
    await expect(task).toHaveCount(0);
    await expect(page.getByText(/Storage error|\{/)).toHaveCount(0); // no raw error on screen
  });

  test('[UI-73] another version holding the data replaces the window until it closes; then the list is back', async ({
    app: page,
  }) => {
    await storageFault(page, 'other-version-open');
    await expect(alert(page, OTHER_VERSION)).toBeVisible();
    await expect(page.getByRole('treeitem')).toHaveCount(0);
    await storageFault(page, null);
    await expect(alert(page, OTHER_VERSION)).toHaveCount(0);
    await expect(row(page, 'Call electrician about the inverter')).toBeVisible();
  });

  test('[UI-73] data that needs a newer version replaces the window for good', async ({ app: page }) => {
    await storageFault(page, 'needs-newer-version');
    await expect(alert(page, NEWER)).toBeVisible();
    await storageFault(page, null);
    await expect(alert(page, NEWER)).toBeVisible();
    await expect(page.getByRole('treeitem')).toHaveCount(0);
  });

  // The storage-pressure check's (3) (docs/phases.md): a real write refused, not the dev hook's fault. Chromium alone can
  // shrink an origin's quota (DevTools' `Storage.overrideQuotaForOrigin`); the database's next write then fails as on a
  // full disk. Its own page, as the fault it raises is the point: the fixture's page would fail the test on it.
  test('[UI-73] a write refused for lack of space shows the banner; what was saved stays, and after a reload with room the app saves again', async ({
    browser,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'only Chromium lets a test shrink the storage quota');
    const context = await browser.newContext();
    const page = await context.newPage();
    const faults: string[] = [];
    page.on('console', (m) => void (m.type() === 'error' && m.text().startsWith(FAULT_LOG) && faults.push(m.text())));
    await goToApp(page);
    await enterTasks(page, ['Saved before the space ran out'], 'n');
    const cdp = await context.newCDPSession(page);
    const origin = new URL(page.url()).origin;
    const { usage } = await cdp.send('Storage.getUsageAndQuota', { origin });
    await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: usage }); // no room at all, so any write that grows the database is refused (review F1 of eb8165c)

    await page.keyboard.press('n');
    await page.keyboard.type('Typed when no space was left');
    await page.keyboard.press('Enter');
    await expect(alert(page, RUNTIME)).toBeVisible(); // said, not silent
    await expect(page.getByText(/Couldn’t finish/)).toHaveCount(0); // the banner's, not a toast (Q72)
    expect(faults.length).toBeGreaterThan(0);
    expect(faults.every((f) => f.includes('StorageWriteError'))).toBe(true); // the write's refusal, nothing else

    await cdp.send('Storage.overrideQuotaForOrigin', { origin }); // room again
    await page.reload();
    await expect(row(page, 'Saved before the space ran out')).toBeVisible();
    await expect(alert(page, RUNTIME)).toHaveCount(0);
    await enterTasks(page, ['Saved once there was room'], 'n');
    await page.reload();
    await expect(row(page, 'Saved once there was room')).toBeVisible();
    await expect(row(page, 'Saved before the space ran out')).toBeVisible();
    await context.close();
  });
});
