// [UI-36] on the real stack (B-48): the built web app on Evolu, in the browser, with 10,000 tasks at depth 8, imported as
// a person would. It measures what a person waits for: the import, the first open of each view (Evolu answers a repeat
// from its cache, so only a first open, or one after a change, costs), a completion, and a start. Alone, one worker
// (`npm run perf:browser`, ADR 051, ADR 178): measured beside other tests, it measures the load.
import { arch, platform } from 'node:os';
import { EMPTY_APP, expect, test } from '../e2e/support/fixtures';
import { largeExport } from '../e2e/support/dataset';
import { withHooks } from '../e2e/support/hooks';
import { importFile } from '../e2e/support/import';
import { HOST_KEYS } from '../e2e/support/platform';
import { queueIdle } from '../e2e/support/queue';
import { listRowCount, row } from '../e2e/support/rows';
import { screenTitle } from '../e2e/support/landmarks';
import { BANNER_TEXT } from '../../packages/core/src/problems';

const onAppleSilicon = platform() === 'darwin' && arch() === 'arm64';
/**
 * ADR 178: the budgets on an M-series Mac. [UI-36]'s 150 ms is Today's first open, the view the Node budget opens
 * (`measure.ts`); the rest are about twice what the fixes measured (B-48, ADR 179, ADR 181), so a regression of their kind fails.
 */
const BUDGET = { today: 150, anyView: 350, complete: 120, start: 1_000, settled: 2_000, import: 30_000 };
const VIEWS = [['3', 'Upcoming'], ['4', 'Anytime'], ['5', 'Someday'], ['1', 'Inbox'], ['2', 'Today']] as const;

test('[UI-36] at 10,000 tasks on Evolu in the browser: opening a view, a completion, a start', async ({ page }, info) => {
  // Its budgets are an M-series Mac's; elsewhere (the VPS) the import alone may outlast the import helper's wait.
  test.skip(!onAppleSilicon, 'the browser budget is defined for an M-series Mac (docs/spec/ui.md [UI-36])');
  test.setTimeout(600_000);
  const file = await largeExport(10_000);
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
  let t = performance.now();
  await importFile(page, file);
  const importMs = performance.now() - t;
  await page.keyboard.press('Escape'); // back to the list
  await queueIdle(page);

  // A view's first open: the key, the queue's job (the query, the rows) and the next frame, timed in the page.
  const open = (key: string) => withHooks(page, async (h, a) => {
    const start = performance.now();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: a.key, metaKey: a.mac, ctrlKey: !a.mac, bubbles: true }));
    await h.__cinnabar.idle();
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    return performance.now() - start;
  }, { key, mac: HOST_KEYS === 'mac' });
  const opens: Record<string, number> = {};
  for (const [key, name] of VIEWS) {
    opens[name] = await open(key);
    await expect(screenTitle(page)).toHaveText(name);
  }
  expect(await listRowCount(page)).toBeGreaterThan(0);

  // A completion in Today, until its refresh is done.
  const first = page.getByRole('treeitem').first();
  const title = (await first.locator('.title').textContent()) ?? '';
  t = performance.now();
  await row(page, title).getByRole('checkbox').click();
  await queueIdle(page);
  const completeMs = performance.now() - t;

  // A start: a reload, until the list's rows are drawn, and until the queue is idle. Only where the data lasts: a
  // browser that keeps nothing (Playwright's WebKit) starts empty, under [UI-73]'s banner, and is no start to time.
  // The first row's time comes from the page (since navigation): Playwright's own check waits for a free main thread,
  // which the work after the list (the repairs, ADR 181) holds for a while.
  await page.addInitScript(() => {
    const seen = new MutationObserver(() => {
      if (!document.querySelector('[role=treeitem]')) return;
      (window as unknown as { firstRowAt?: number }).firstRowAt = performance.now();
      seen.disconnect();
    });
    seen.observe(document, { childList: true, subtree: true });
  });
  t = performance.now();
  await page.reload();
  const rows = page.getByRole('treeitem').first();
  const keepsNothing = page.getByRole('alert').filter({ hasText: BANNER_TEXT.volatile });
  await expect(rows.or(keepsNothing).first()).toBeVisible({ timeout: 120_000 });
  let startMs: number | null = null; // to the first rows: what a person waits for (ADR 181)
  let settledMs: number | null = null; // to the queue's end: the repairs and the counts after the list
  if (await rows.isVisible()) {
    await queueIdle(page);
    settledMs = performance.now() - t;
    startMs = await page.evaluate(() => (window as unknown as { firstRowAt?: number }).firstRowAt ?? null);
  }

  const result = { browser: info.project.name, importMs, opens, completeMs, startMs, settledMs };
  const rounded = JSON.stringify(result, (_, v: unknown) => (typeof v === 'number' ? Math.round(v) : v));
  console.log(`perf (browser): ${rounded}`);
  expect.soft(opens.Today, '[UI-36] Today’s first open').toBeLessThan(BUDGET.today);
  for (const [name, ms] of Object.entries(opens)) expect.soft(ms, `${name}’s first open`).toBeLessThan(BUDGET.anyView);
  expect.soft(completeMs, 'a completion').toBeLessThan(BUDGET.complete);
  if (startMs !== null) expect.soft(startMs, 'a start, to the first row').toBeLessThan(BUDGET.start);
  if (settledMs !== null) expect.soft(settledMs, 'a start, to its repairs and counts done').toBeLessThan(BUDGET.settled);
  expect.soft(importMs, 'the import').toBeLessThan(BUDGET.import);
});
