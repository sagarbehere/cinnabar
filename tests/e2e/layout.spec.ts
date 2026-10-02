import type { Locator, Page } from '@playwright/test';
import { APP, expect, row, test } from './support';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const box = async (locator: Locator) => (await locator.boundingBox())!;
const css = (locator: Locator, prop: string) => locator.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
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
  test('[UI-03] [UI-62] the sidebar is 248px: quick find, built-in views, groups, then new view, sync status and the Help, Trash and Settings icons', async ({ app: page }) => {
    const sidebar = page.getByRole('complementary', { name: 'Views' });
    expect((await box(sidebar)).width).toBe(248);
    const labels = await sidebar.locator('button:not(.icon-button), .sync').allInnerTexts();
    expect(labels.map((l) => l.replace(/\s+\d+$/, '').trim()).filter(Boolean)).toEqual([
      expect.stringContaining('Quick find'), 'Inbox', 'Today', 'Upcoming', 'Anytime', 'Someday', 'Logbook', 'All tasks', 'New view', 'Local only',
    ]);
    // [UI-62] After the sync status: Help, Trash and Settings (not in the mock).
    expect(await sidebar.locator('.sync .icon-button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['Help', 'Trash, 1 item', 'Settings']);
  });

  test('[UI-04] the header shows the title in the serif at 38px, a date, the filter pill and view options', async ({ app: page }) => {
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toHaveText('Today');
    expect(await css(title, 'font-size')).toBe('38px');
    expect(await css(title, 'font-family')).toMatch(/Newsreader/);
    await expect(page.getByText('Sunday, 27 September')).toBeVisible();
    // The pill only shows the filter (ADR 030): not a button.
    await expect(page.getByTitle('Filter: open · (do ≤ today | due ≤ today | deadline ≤ today) · by top-level task')).toBeVisible();
    await expect(page.getByRole('button', { name: /^open ·/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'View options' })).toBeVisible();
  });

  test('[VIEW-04] every view shows its filter', async ({ app: page }) => {
    const expected: Record<string, string> = {
      Inbox: 'open · inbox · no do · no tags · !someday',
      Today: 'open · (do ≤ today | due ≤ today | deadline ≤ today) · by top-level task',
      Upcoming: 'open · do > today · by do date',
      Anytime: 'open · no do · !someday · by top-level task',
      Someday: 'open · someday · by top-level task',
      Logbook: 'done',
      'All tasks': 'all tasks · by top-level task', // [VIEW-15]
    };
    for (const [n, [name, summary]] of Object.entries(expected).entries()) {
      await page.keyboard.press(`${mod}+${n + 1}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await expect(page.getByTitle(`Filter: ${summary}`, { exact: true })).toBeVisible();
    }
  });

  test('[UI-05] the detail pane is 408px with breadcrumb, serif title, fields, properties and a footer', async ({ app: page }) => {
    await page.keyboard.press('ArrowDown'); // Todo app (a context row, [UI-43])
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    const pane = page.getByRole('region', { name: 'Task details' });
    await expect(pane).toBeVisible();
    expect((await box(pane)).width).toBe(408);
    await expect(pane.locator('.crumbs')).toHaveText(/Todo app\s*Evolu spike/);
    const title = pane.getByRole('textbox', { name: 'Title' });
    await expect(title).toHaveValue('Raw SQL WHERE through Kysely');
    expect(await css(title, 'font-size')).toBe('26px');
    for (const label of ['Do date', 'Due', 'Deadline', 'Tags', 'Priority', 'Energy', 'Estimate', 'Context']) await expect(pane.getByText(label, { exact: true })).toBeVisible();
    await expect(pane.getByRole('button', { name: 'Edit fields' })).toBeVisible();
    await expect(pane.locator('.footer')).toHaveText(/Created .* · updated by mac-studio/);
    await page.keyboard.press('Escape'); // collapsible
    await expect(pane).toHaveCount(0);
  });

  test('[UI-06] details open in the right-hand pane; the row edits the title and its own fields', async ({ app: page }) => {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tree').getByRole('combobox', { name: 'Title' })).toHaveCount(1); // the row editor
    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    const shell = await box(page.locator('main'));
    expect((await box(page.getByRole('region', { name: 'Task details' }))).x).toBeGreaterThanOrEqual(shell.x + shell.width - 1);
    await expect(page.getByRole('tree').getByRole('textbox')).toHaveCount(0);
  });

  test('[UI-07] rows: circle checkbox, title, right-aligned chips, 28px per level, chevron, selected background', async ({ app: page }) => {
    const spike = row(page, 'Evolu spike');
    const child = row(page, 'Raw SQL WHERE through Kysely');
    const grandchild = row(page, 'Force-quit and reopen');
    const pad = async (r: typeof spike) => parseFloat(await css(r, 'padding-left'));
    expect((await pad(child)) - (await pad(spike))).toBe(28);
    expect((await pad(grandchild)) - (await pad(child))).toBe(28);
    await expect(spike.getByRole('button', { name: 'Collapse' })).toBeVisible();
    const check = await box(child.getByRole('checkbox'));
    expect([check.width, check.height]).toEqual([18, 18]);
    expect(await css(child.getByRole('checkbox'), 'border-radius')).toBe('50%');
    const chips = await box(child.locator('.chips'));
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

test.describe('state and scale', () => {
  test('[UI-29] the list is virtualized', async ({ page }) => {
    await page.goto(`/?seed=large&today=${FIXTURE_TODAY}`);
    await expect(page.getByRole('treeitem').first()).toBeVisible({ timeout: 60_000 }); // seeding 600 tasks through core: ~13 s on the Mac
    await page.keyboard.press(`${mod}+5`); // Someday: few; Anytime (⌘4) has many tasks without a do date
    await page.keyboard.press(`${mod}+4`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anytime');
    // The heading changes a moment before the new list loads: wait for the rows.
    const total = () => page.evaluate(() => (window as unknown as { __todos: { listRows: { value: unknown[] } } }).__todos.listRows.value.length);
    await expect.poll(total, { timeout: 15_000 }).toBeGreaterThan(120); // 157 tasks match Anytime in the 600-task seed
    expect(await page.getByRole('treeitem').count()).toBeLessThan(80); // only about a screenful is in the DOM
  });

  test('[SYNC-04] with sync disabled the app makes no network connections', async ({ page }) => {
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
    await page.goto(APP);
    await expect(page.getByRole('treeitem').first()).toBeVisible();
    await page.keyboard.press('n');
    await expect(page.locator('.entry-input')).toBeFocused();
    await page.keyboard.type('Offline task');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Offline task')).toBeVisible();
    await page.waitForTimeout(500);
    // Vite's dev server uses a WebSocket for hot reload; the app itself opens none.
    const appSockets = await page.evaluate(() => (window as unknown as { __sockets: number }).__sockets);
    expect(appSockets).toBeLessThanOrEqual(1);
    expect(external).toEqual([]);
  });
});
