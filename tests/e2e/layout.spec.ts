import type { Locator, Page } from '@playwright/test';
import { APP, expect, test, loadPage } from './support/fixtures';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { row, taskPane } from './support/rows';
import { scaledMs } from './support/timing';
import { screenTitle, sidebar } from './support/landmarks';
import { entryRow } from './support/entry';

/** How long after a write a sync attempt would have opened a socket or sent a request: nothing to poll for, so a wait. */
const SYNC_ATTEMPT_MS = 500;

const box = async (locator: Locator) => (await locator.boundingBox())!;
const css = (locator: Locator, prop: string) =>
  locator.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('div');
    probe.style.color = `var(${n})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);

test.describe('layout', () => {
  test('[UI-03] [UI-62] the sidebar is 248px: quick find, built-in views, groups, then new view, sync status and the Help, Trash and Settings icons', async ({
    app: page,
  }) => {
    const views = sidebar(page);
    expect((await box(views)).width).toBe(248);
    const labels = await views.locator('button:not(.footer-icon)').allInnerTexts(); // the sync status's dot has no text while local only
    expect(labels.map((l) => l.replace(/\s+\d+$/, '').trim()).filter(Boolean)).toEqual([
      expect.stringContaining('Quick find'),
      'Inbox',
      'Today',
      'Upcoming',
      'Anytime',
      'Someday',
      'Logbook',
      'All tasks',
      'New view',
    ]);
    // [UI-76] Then the sync status: a dot, quiet while local only, its words its name.
    await expect(
      views.getByRole('button', { name: 'Sync is off: this device keeps its data to itself.' }),
    ).toBeVisible();
    // [UI-62] After the sync status: Help, Trash and Settings (not in the mock).
    expect(
      await views.locator('.sync .footer-icon').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))),
    ).toEqual(['Help', 'Trash, 1 item', 'Settings']);
  });

  test('[UI-04] [UI-118] the header shows the title in the serif as the Large Title, a date, the filter pill and view options', async ({
    app: page,
  }) => {
    const title = screenTitle(page);
    await expect(title).toHaveText('Today');
    expect(await css(title, 'font-size')).toBe('40px'); // [UI-118] at the default text size
    expect(await css(title, 'font-family')).toMatch(/Newsreader/);
    await expect(page.getByText('Sunday, 27 September')).toBeVisible();
    // The pill shows the filter (ADR 030): not a button, but for its grouping (ADR 212's amendment, point 11).
    await expect(page.getByTitle('Filter: open · (do ≤ today | due ≤ today | deadline ≤ today)')).toBeVisible();
    await expect(page.getByRole('button', { name: /^open ·/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'by top-level task' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'View actions' })).toBeVisible(); // [UI-04] ADR 188: the view's menu
  });

  test('[VIEW-04] every view shows its filter', async ({ app: page }) => {
    const expected: Record<string, [string, string | null]> = {
      // the filter, and the grouping's button (ADR 212's amendment, point 11)
      Inbox: ['open · inbox · no do · no tags · !someday', null],
      Today: ['open · (do ≤ today | due ≤ today | deadline ≤ today)', 'by top-level task'],
      Upcoming: ['open · do > today', 'by do date'],
      Anytime: ['open · no do · !someday', 'by top-level task'],
      Someday: ['open · someday', 'by top-level task'],
      Logbook: ['done', null],
      'All tasks': ['all tasks', 'by top-level task'], // [VIEW-15]
    };
    for (const [n, [name, [summary, grouping]]] of Object.entries(expected).entries()) {
      await page.keyboard.press(`${mod}+${n + 1}`);
      await expect(screenTitle(page)).toHaveText(name);
      const pill = page.getByTitle(`Filter: ${summary}`, { exact: true });
      await expect(pill).toBeVisible();
      await expect(pill.getByRole('button')).toHaveText(grouping === null ? [] : [grouping]);
    }
  });

  test('[UI-05] the detail pane is 408px with breadcrumb, serif title, fields, properties and a footer', async ({
    app: page,
  }) => {
    await page.keyboard.press('ArrowDown'); // Todo app (a context row, [UI-43])
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    const pane = taskPane(page);
    await expect(pane).toBeVisible();
    expect((await box(pane)).width).toBe(408);
    await expect(pane.locator('.crumbs')).toHaveText(/Todo app\s*Evolu spike/);
    const title = pane.getByRole('textbox', { name: 'Title' });
    await expect(title).toHaveValue('Raw SQL WHERE through Kysely');
    expect(await css(title, 'font-size')).toBe('26px'); // [UI-118] Title 2, at the default text size
    for (const label of ['Do date', 'Due', 'Deadline', 'Tags', 'Priority', 'Energy', 'Estimate', 'Context'])
      await expect(pane.getByText(label, { exact: true })).toBeVisible();
    await expect(pane.getByRole('button', { name: 'Edit fields' })).toBeVisible();
    await expect(pane.locator('.footer')).toHaveText(/Created .* · updated by mac-studio/);
    await page.keyboard.press('Escape'); // collapsible
    await expect(pane).toHaveCount(0);
  });

  test('[UI-06] details open in the right-hand pane; the row edits the title and its own fields', async ({
    app: page,
  }) => {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tree').getByRole('combobox', { name: 'Title' })).toHaveCount(1); // the row editor
    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    const shell = await box(page.locator('main'));
    expect((await box(taskPane(page))).x).toBeGreaterThanOrEqual(shell.x + shell.width - 1);
    await expect(page.getByRole('tree').getByRole('textbox')).toHaveCount(0);
  });

  test('[UI-07] rows: circle checkbox, title, right-aligned chips, 28px per level, chevron, selected background', async ({
    app: page,
  }) => {
    const spike = row(page, 'Evolu spike');
    const child = row(page, 'Raw SQL WHERE through Kysely');
    const grandchild = row(page, 'Force-quit and reopen');
    const pad = async (r: typeof spike) => parseFloat(await css(r, 'padding-left'));
    expect((await pad(child)) - (await pad(spike))).toBe(28); // at every text size
    expect((await pad(grandchild)) - (await pad(child))).toBe(28);
    await expect(spike.getByRole('button', { name: 'Collapse' })).toBeVisible();
    const check = await box(child.getByRole('checkbox'));
    expect([check.width, check.height]).toEqual([18, 18]);
    expect(await css(child.getByRole('checkbox'), 'border-radius')).toBe('50%');
    const chips = await box(child.locator('.trail')); // all of the row's chips
    expect(chips.x + chips.width).toBeGreaterThan((await box(child)).x + (await box(child)).width - 20);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    const selected = await token(page, '--row-sel');
    // [UI-54] The highlight is a layer behind the row (so selected neighbours can sit 2px apart).
    await expect.poll(() => child.evaluate((el) => getComputedStyle(el, '::before').backgroundColor)).toBe(selected);
  });
});

test.describe('accessibility', () => {
  test('[UI-30] the list is an ARIA tree with levels and expanded state', async ({ app: page }) => {
    const tree = page.getByRole('tree', { name: 'Today' });
    await expect(tree).toHaveAttribute('aria-multiselectable', 'true');
    await expect(row(page, 'Todo app')).toHaveAttribute('aria-level', '1'); // a context row is a task too ([UI-43])
    await expect(row(page, 'Evolu spike')).toHaveAttribute('aria-level', '2');
    await expect(row(page, 'Evolu spike')).toHaveAttribute('aria-expanded', 'true');
    await expect(row(page, 'Raw SQL WHERE through Kysely')).toHaveAttribute('aria-level', '3');
    await expect(row(page, 'Force-quit and reopen')).toHaveAttribute('aria-level', '4');
    await expect(row(page, 'Force-quit and reopen')).not.toHaveAttribute('aria-expanded', /.*/);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(tree).toHaveAttribute('aria-activedescendant', /^task-/);
    await page.keyboard.press('ArrowLeft'); // collapse
    await expect(row(page, 'Evolu spike')).toHaveAttribute('aria-expanded', 'false');
    await expect(row(page, 'Raw SQL WHERE through Kysely')).toHaveCount(0);
  });

  test('[UI-31] keyboard focus is always visible', async ({ app: page }) => {
    await page.keyboard.press('ArrowDown');
    const active = row(page, 'Todo app');
    const accent = await token(page, '--acc');
    await expect.poll(() => css(active, 'outline-style')).toBe('solid');
    await expect.poll(() => css(active, 'outline-color')).toBe(accent);
    await page.keyboard.press(`${mod}+k`);
    const input = page.getByRole('combobox');
    await expect(input).toBeFocused();
  });
});

test.describe('state', () => {
  test('[SYNC-04] with no relay set the app makes no network connections', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __sockets: number; WebSocket: typeof WebSocket };
      w.__sockets = 0;
      const Real = w.WebSocket;
      w.WebSocket = class extends Real {
        constructor(...args: ConstructorParameters<typeof WebSocket>) {
          super(...args);
          w.__sockets++;
        }
      } as typeof WebSocket;
    });
    const external: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.hostname !== 'localhost') external.push(r.url());
    });
    await loadPage(page, APP);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await page.keyboard.press('n');
    await expect(entryRow(page)).toBeFocused();
    await page.keyboard.type('Offline task');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Offline task')).toBeVisible();
    await queueIdle(page);
    await page.waitForTimeout(scaledMs(SYNC_ATTEMPT_MS));
    // Vite's dev server uses a WebSocket for hot reload; the app itself opens none.
    const appSockets = await page.evaluate(() => (window as unknown as { __sockets: number }).__sockets);
    expect(appSockets).toBeLessThanOrEqual(1);
    expect(external).toEqual([]);
  });
});
