// Opening a screen or a view as a person does (a sidebar click, a view's key, Settings' or Help's button), then waiting
// for the job it queued: the opening job loads and draws the rows again, so a test that acts on a row at once may act on
// one being replaced (a right-click or a long-press landing on a row going). A click's or a key's handler queues that
// job as it runs, before Playwright's click or press resolves, so the queue's idle after it covers the redraw. The specs
// open screens only through these (signature `e2e-screen-open`); `goToApp` and `openApp` are the start's. They wait for
// the opening job, not for a title: an editor with unsaved changes asks first (that job only shows the question), and
// the screen opens on the answer's click, which the test waits for itself.
import type { Page } from '@playwright/test';
import { sidebar } from './landmarks';
import { mod } from './keys';
import { queueIdle } from './queue';

/** [CMD-45] The view at `n` in the sidebar's order, by its key (⌘1–9 on the Mac, Ctrl elsewhere). */
export async function openViewByKey(page: Page, n: number): Promise<void> {
  await page.keyboard.press(`${mod}+${n}`);
  await queueIdle(page);
}

/** [UI-01] A view by a click on its name in the sidebar (`name`: the name's start, its count may follow). */
export async function openView(page: Page, name: string): Promise<void> {
  await sidebarButton(page, name).click();
  await queueIdle(page);
}

/** [UI-01] A view's button in the sidebar, found by the start of its name (a count may follow). */
const sidebarButton = (page: Page, name: string) =>
  sidebar(page).getByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });

/** [UI-63] The Trash, by its button in the sidebar. */
export async function openTrash(page: Page): Promise<void> {
  await openView(page, 'Trash');
}

/** [CMD-51] Settings, by its key (`key`) or its button. */
export async function openSettings(page: Page, by: 'key' | 'click' = 'click'): Promise<void> {
  if (by === 'key') await page.keyboard.press(`${mod}+,`);
  else await page.getByRole('button', { name: 'Settings' }).click();
  await queueIdle(page);
}

/** [UI-60] Help, by its button in the sidebar. */
export async function openHelp(page: Page): Promise<void> {
  await sidebar(page).getByRole('button', { name: 'Help' }).click();
  await queueIdle(page);
}
