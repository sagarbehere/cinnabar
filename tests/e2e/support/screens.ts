// Opening a screen or a view as a person does (a sidebar click, a view's key, Settings' or Help's button), then waiting
// for the job it queued: the opening job loads and draws the rows again, so a test that acts on a row at once may act on
// one being replaced (a right-click or a long-press landing on a row going). A click's or a key's handler queues that
// job as it runs, before Playwright's click or press resolves, so the queue's idle after it covers the redraw. The specs
// open screens only through these (signature `e2e-screen-open`); `goToApp` and `openApp` are the start's. They wait for
// the opening job, not for a title: an editor with unsaved changes asks first (that job only shows the question), and
// the screen opens on the answer's click, which the test waits for itself.
import type { Locator, Page } from '@playwright/test';
import { sidebar } from './landmarks';
import { mod } from './keys';
import { queueIdle } from './queue';

/** [CMD-45] The view at `n` in the sidebar's order, by its key (⌘1–9 on the Mac, Ctrl elsewhere). */
export async function openViewByKey(page: Page, n: number): Promise<void> {
  await page.keyboard.press(`${mod}+${n}`);
  await queueIdle(page);
}

/** How a sidebar button is pressed: a click, or the phone's tap (on the views screen, which the test has shown). */
export type Press = 'click' | 'tap';
const press = (button: Locator, by: Press) => (by === 'tap' ? button.tap() : button.click());

/**
 * [UI-01] A view by its name in the sidebar (`name`: the name's start, its count may follow), or by a locator of its
 * button where a name's start is shared ("Today" and "Today · #calls"), clicked or tapped.
 */
export async function openView(page: Page, view: string | Locator, by: Press = 'click'): Promise<void> {
  await press(typeof view === 'string' ? sidebarButton(page, view) : view, by);
  await queueIdle(page);
}

/** [UI-01] A view's button in the sidebar, found by the start of its name (a count may follow). */
const sidebarButton = (page: Page, name: string) =>
  sidebar(page).getByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });

/** [UI-63] The Trash, by its button in the sidebar. */
export async function openTrash(page: Page, by: Press = 'click'): Promise<void> {
  await openView(page, 'Trash', by);
}

/** [CMD-51] Settings, by its key (`key`), its button, or the phone's tap on it in the views screen. */
export async function openSettings(page: Page, by: 'key' | Press = 'click'): Promise<void> {
  if (by === 'key') await page.keyboard.press(`${mod}+,`);
  else if (by === 'tap') await sidebar(page).getByRole('button', { name: 'Settings' }).tap();
  else await page.getByRole('button', { name: 'Settings' }).click();
  await queueIdle(page);
}

/** [UI-60] Help, by its key (`key`: `?`, on its Keyboard shortcuts page), or its button in the sidebar, clicked or tapped. */
export async function openHelp(page: Page, by: 'key' | Press = 'click'): Promise<void> {
  if (by === 'key') await page.keyboard.press('?');
  else await press(sidebar(page).getByRole('button', { name: 'Help' }), by);
  await queueIdle(page);
}
