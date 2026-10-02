// Shared helpers for the end-to-end tests.
import { expect, test as playwright, type Page } from '@playwright/test';
import type { StoredTask } from '../../apps/app/src/dev';
import { formatKeys } from '../../packages/core/src/commands/registry';
import { createContext, systemClock } from '../../packages/core/src/context';
import { exportData, type ExportFile } from '../../packages/core/src/export';
import { seedLarge } from '../../packages/core/src/seed';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { createSqliteAdapter } from '../../packages/storage/src/sqlite-adapter';
import { newWorkerCoverage, recordTest, recording, recordWorker, type WorkerCoverage } from '../../scripts/test-impact/record';

/**
 * ADR 042: in a recording run (TEST_IMPACT_RECORD=1, the background full run), each Chromium test's
 * page records which source lines ran, for choosing tests later. Otherwise the page is untouched.
 */
const base = playwright.extend<{ page: Page }, { impactLines: WorkerCoverage }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the empty pattern for a fixture without dependencies
  impactLines: [async ({}, use, workerInfo) => {
    const worker = newWorkerCoverage();
    await use(worker);
    if (recording()) recordWorker(worker, workerInfo.workerIndex);
  }, { scope: 'worker' }],
  page: async ({ page, browserName, impactLines }, use, testInfo) => {
    const record = recording() && browserName === 'chromium';
    if (record) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await use(page);
    if (record) {
      const entries = await page.coverage.stopJSCoverage();
      await recordTest(entries, { file: testInfo.file, line: testInfo.line, title: testInfo.titlePath.slice(1).join(' › ') }, impactLines);
    }
  },
});

export const APP = `/?seed=fixture&today=${FIXTURE_TODAY}`;
/** A new install: no seed, so only what the app makes for itself (the fixture's date still). */
export const EMPTY_APP = `/?today=${FIXTURE_TODAY}`;

/** The platform's command modifier for key presses: `${mod}+k` (R-41: the one place that asks the platform). */
export const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

/** A key combination as the app shows it on this platform (`Mod+2` → ⌘2 or Ctrl+2), from the same formatter. */
export const shownKeys = (keys: string): string => formatKeys(keys, process.platform === 'darwin' ? 'mac' : 'other');

/** The app with the fixture and, with `linger`, shorter countdowns (`?linger=`) for tests that wait for them. */
export async function openApp(page: Page, o: { linger?: number } = {}): Promise<void> {
  await page.goto(o.linger ? `${APP}&linger=${o.linger}` : APP);
  await expect(page.getByRole('treeitem').first()).toBeVisible();
}

/** The task details pane, whichever landmark role it has (Q12 makes it one). */
export const taskPane = (page: Page) => page.getByLabel('Task details');

/** "Pin as view" on a task from its right-click menu, into the sidebar group `group`; ends on the new view. */
export async function pinAsView(page: Page, title: string, group: string): Promise<void> {
  await row(page, title).click({ button: 'right' });
  await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
  await pickerOpen(page, 'Pin as view');
  await page.keyboard.type(group);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
}

/** How many rows the list holds (drawn or not): the app's own count, through its dev-only handle. */
export const listRowCount = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __todos: { listRows: { value: unknown[] } } }).__todos.listRows.value.length);

/**
 * Test-only countdown lengths (`?linger=`), scaled on a slow machine (E2E_SLOW_MACHINE, see
 * playwright.config.ts): at 0.7 s a countdown could end before a slow machine got to check it.
 * ×3 still left [UI-46] "removes it at once" (within half a countdown) failing 1 run in 20 on the
 * loaded VPS, so ×5.
 */
export const lingerMs = (ms: number) => (process.env.E2E_SLOW_MACHINE ? ms * 5 : ms);

/**
 * [CMD-06] A page that must be driven by keyboard alone: any trusted mouse or pointer event fails
 * the test.
 */
export const test = base.extend<{ app: Page; keyboardOnly: Page }>({
  app: async ({ page }, use) => {
    await page.goto(APP);
    await expect(page.getByRole('tree')).toBeVisible();
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await use(page);
  },
  keyboardOnly: async ({ page }, use) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __mouse: string[] };
      w.__mouse = [];
      for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'contextmenu', 'wheel']) {
        window.addEventListener(type, (e) => e.isTrusted && w.__mouse.push(type), { capture: true });
      }
    });
    await page.goto(APP);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await use(page);
    expect(await page.evaluate(() => (window as unknown as { __mouse: string[] }).__mouse), 'the mouse was used').toEqual([]);
  },
});
export { expect };

/** The title of the active (keyboard-focused) row. */
export const activeTitle = (page: Page) =>
  page.evaluate(() => {
    const id = document.querySelector('[role=tree]')?.getAttribute('aria-activedescendant');
    return id ? document.getElementById(id)?.querySelector('.title, .title-input')?.textContent?.trim() : null;
  });

export const row = (page: Page, title: string) => page.getByRole('treeitem').filter({ hasText: title }).first();

/**
 * [SYNC-03] Simulates a change arriving from another device: a direct write to the database (as
 * the sync layer makes), which refreshes the view while the user may be in the middle of something.
 * By default another device edits the notes of "Book dentist"; `values` and `title` change what and
 * where. Resolves once the app has refreshed, through the change signal alone (ADR 057). The one place E2E tests write rows (ADR 049).
 */
export async function syncedChange(page: Page, o: { title?: string; values?: Record<string, unknown> } = {}) {
  await page.evaluate(async ({ title, values }) => {
    type Storage = { query(q: unknown): Promise<{ id: string }[]>; mutate(ops: unknown[]): Promise<void> };
    const todos = (window as unknown as { __todos: { core: { storage: Storage }; idle(): Promise<void> } }).__todos;
    const storage = todos.core.storage;
    const [task] = await storage.query({ sql: 'SELECT id FROM task WHERE title = ?', params: [title] });
    await storage.mutate([{ type: 'update', table: 'task', id: task!.id, values: values ?? { notes: `synced ${Date.now()}` } }]);
    await todos.idle(); // the refresh the change signal posted (ADR 057), never one started here
  }, { title: o.title ?? 'Book dentist', values: o.values ?? null });
}

/** [UI-73] Raises a storage fault as the database would report it, or clears it (`null`): the dev hook in `dev.ts`. */
export async function storageFault(page: Page, kind: 'needs-newer-version' | 'other-version-open' | 'runtime' | 'sync' | null) {
  await page.evaluate((k) => (window as unknown as { __fault: (kind: string | null) => void }).__fault(k), kind);
}

/**
 * [UI-29] The large dataset (ADR 050), built through core in Node on the SQLite stand-in and exported
 * (ADR 056): `importFile` loads it in seconds, where seeding in the browser takes ~20 ms a task.
 */
export async function largeExport(tasks: number): Promise<ExportFile> {
  const storage = createSqliteAdapter();
  await seedLarge(storage, { tasks });
  return exportData(createContext({ storage, device: 'mac-studio', clock: systemClock }));
}

/** Imports a file into an empty account through Settings → Data, as a user would ([EXP-02]); resolves once the toast says so. */
export async function importFile(page: Page, file: unknown): Promise<void> {
  await page.keyboard.press(`${mod}+,`);
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Data', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await settings.getByRole('button', { name: 'Import into an empty account: choose a file' }).click();
  await (await chooser).setFiles({ name: 'export.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByRole('status')).toContainText('Imported', { timeout: 30_000 });
}

/**
 * Holds the app's serial queue, as a slow write would, until `releaseQueue` (the dev hook in `dev.ts`,
 * ADR 055): input made meanwhile waits behind it. Release within 10 s, or the watchdog does (ADR 053).
 */
export async function holdQueue(page: Page) {
  await page.evaluate(() => (window as unknown as { __holdQueue: () => void }).__holdQueue());
}
export async function releaseQueue(page: Page) {
  await page.evaluate(() => (window as unknown as { __releaseQueue: () => void }).__releaseQueue());
}

/**
 * A task's own stored fields (do, due, deadline, someday, tags, property values by key), read through
 * core by the app's dev-only `window.__reads` (ADR 049), never through SQL. Null if no live task has
 * that title.
 */
export async function storedTask(page: Page, title: string): Promise<StoredTask | null> {
  return page.evaluate((t) => (window as unknown as { __reads: { storedTask(t: string): Promise<StoredTask | null> } }).__reads.storedTask(t), title);
}

/** [CMD-27] The entry row for new tasks, once it's open and focused. */
export async function entryOpen(page: Page) {
  const input = page.locator('.entry-input');
  await expect(input).toBeFocused();
  return input;
}

/**
 * [CMD-27] Opens the entry row with `key` (if given), types each title with ⇧Enter after it, to
 * keep adding (ADR 026; a string starting with Tab or Shift+Tab presses that key first), then ends
 * the entry with Esc on the empty row.
 */
export async function enterTasks(page: Page, titles: readonly string[], key?: string) {
  if (key) await page.keyboard.press(key);
  await entryOpen(page);
  for (const t of titles) {
    const [, indent, title] = /^(?:(Tab|Shift\+Tab) )?(.*)$/.exec(t) as unknown as [string, string | undefined, string];
    if (indent) await page.keyboard.press(indent);
    await page.keyboard.type(title);
    await page.keyboard.press('Shift+Enter');
    await expect(row(page, title)).toBeVisible();
    await entryOpen(page);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.entry-input')).toHaveCount(0);
}

/** Waits until a picker is open with its input focused (as a person would see it before typing). */
export async function pickerOpen(page: Page, name?: string) {
  await expect(page.getByRole('combobox', name ? { name } : {})).toBeFocused();
}
