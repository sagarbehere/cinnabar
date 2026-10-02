// [UI-73] Where storage errors show (ADR 052): a banner that keeps the list usable, or a screen only
// when there is no database to use, which clears itself when another version closes. Each message is
// found by its text: in WebKit the "can't store data permanently" banner shows too.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { storageFault } from './support/device';
import { row } from './support/rows';
import { APP_DISPLAY_NAME as APP_NAME } from '../../packages/core/src/app-info';

const RUNTIME = `Something went wrong saving your data. Recent changes may not be saved. Quit and reopen ${APP_NAME}.`;
const OTHER_VERSION = `Another version of ${APP_NAME} has this data open. Close it to continue.`;
const NEWER = `Your data needs a newer version of ${APP_NAME}.`;
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

test.describe('when storage fails', () => {
  test('[UI-73] a storage error while running shows a banner; the list stays and still works', async ({ app: page }) => {
    await storageFault(page, 'runtime');
    await expect(alert(page, RUNTIME)).toBeVisible();
    await storageFault(page, null); // Evolu clearing its error doesn't hide it: it stays until restart
    await expect(alert(page, RUNTIME)).toBeVisible();
    const task = row(page, 'Call electrician about the inverter');
    await task.getByRole('checkbox').click(); // still usable
    await expect(task).toHaveCount(0);
    await expect(page.getByText(/Storage error|\{/)).toHaveCount(0); // no raw error on screen
  });

  test('[UI-73] another version holding the data replaces the window until it closes; then the list is back', async ({ app: page }) => {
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
});
