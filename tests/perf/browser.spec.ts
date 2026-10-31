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
import { entryRow } from '../e2e/support/entry';
import { listRowCount, row } from '../e2e/support/rows';
import { screenTitle } from '../e2e/support/landmarks';
import { BANNER_TEXT } from '../../packages/core/src/problems';

const onAppleSilicon = platform() === 'darwin' && arch() === 'arm64';
/**
 * ADR 178: the budgets on an M-series Mac. [UI-36]'s 150 ms is Today's first open, the view the Node budget opens
 * (`measure.ts`); the rest are about twice what the fixes measured (B-48, ADR 179, ADR 181, ADR 183), so a regression of their kind fails. The completion's
 * was 120 ms on a click that only opened [TREE-11]'s question; a real completion measured 311–329 ms (D53, B-59). A task
 * added in All tasks measured 422–456 ms, 5–8 s before (the iPhone check's P1).
 */
const BUDGET = { today: 150, anyView: 350, completeList: 350, complete: 650, add: 900, start: 1_000, settled: 2_000, import: 30_000, scrollFrame: 60, scrollFilled: 250 };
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

  // A completion in Today, until its refresh is done: of a task with no subtasks, which completes at once ([TREE-11]
  // asks about one with open subtasks, and the question alone is no completion).
  // Two times: until the list is laid out again (what a person waits for: the outline's identity changes, in the
  // page), and until the queue is idle (the rows in view, the counts and the repairs the change set off come after it).
  const leaf = page.getByRole('treeitem').and(page.locator(':not([aria-expanded])')).first();
  const title = (await leaf.locator('.title').textContent()) ?? '';
  await withHooks(page, (h) => {
    const w = window as unknown as { listAt?: number; clickAt?: number };
    const before = h.__cinnabar.state.outline;
    delete w.listAt;
    window.addEventListener('pointerdown', () => void (w.clickAt = performance.now()), { capture: true, once: true });
    const watch = () => (h.__cinnabar.state.outline !== before ? void (w.listAt = performance.now()) : requestAnimationFrame(watch));
    requestAnimationFrame(watch);
  });
  const started = performance.now();
  await row(page, title).getByRole('checkbox').click();
  await queueIdle(page);
  const completeMs = performance.now() - started;
  const completeListMs = await page.evaluate(() => {
    const w = window as unknown as { listAt?: number; clickAt?: number };
    return w.listAt !== undefined && w.clickAt !== undefined ? w.listAt - w.clickAt : null;
  });
  await expect(page.getByRole('alertdialog')).toHaveCount(0); // it completed, rather than asked

  // A task added in All tasks, the largest list (the iPhone check's P1: 6–8 s on the Mac when each list change scanned the
  // list once a row): N, a title, Enter, until the queue is idle (the write, the refresh, the new row shown).
  await open('7');
  await expect(screenTitle(page)).toHaveText('All tasks');
  await queueIdle(page);
  await page.keyboard.press('n');
  await expect(entryRow(page)).toBeFocused();
  await page.keyboard.type('A task added at 10,000');
  t = performance.now();
  await page.keyboard.press('Enter');
  await expect(row(page, 'A task added at 10,000')).toBeVisible();
  await queueIdle(page);
  const addMs = performance.now() - t;

  // Scrolling (ADR 179's rows load only their tasks): a fast flick through Anytime, a screen a frame for 60 frames; then
  // how long until every row in view has its data (the title comes with the outline, the chips with the row).
  await open('4');
  await expect(screenTitle(page)).toHaveText('Anytime');
  const scroll = await withHooks(page, async (h) => {
    const tree = document.querySelector('[role=tree]') as HTMLElement;
    let scroller = tree.parentElement as HTMLElement;
    while (scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement as HTMLElement;
    const frames: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 60; i++) {
      scroller.scrollTop += scroller.clientHeight;
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
      frames.push(performance.now() - last);
      last = performance.now();
    }
    const stopped = performance.now();
    const unloaded = () => [...tree.querySelectorAll<HTMLElement>('[role=treeitem]')].flatMap((el) => (h.__cinnabar.state.rows.has(el.dataset.task ?? '') ? [] : [el.dataset.task ?? el.id]));
    for (let frame = 0; unloaded().length; frame++) {
      if (frame > 600) throw new Error(`Rows in view never loaded: ${unloaded().join(', ')}`); // about 10 s: a probe that can't see its rows fails, not waits
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    }
    frames.sort((a, b) => a - b);
    return { worstFrameMs: frames.at(-1) ?? 0, p95FrameMs: frames[Math.floor(frames.length * 0.95)] ?? 0, filledMs: performance.now() - stopped, scrolledPx: scroller.scrollTop };
  });
  await open('2'); // back to Today, the view the start opens again
  await expect(screenTitle(page)).toHaveText('Today');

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

  const result = { browser: info.project.name, importMs, opens, scroll, completeListMs, completeMs, addMs, startMs, settledMs };
  const rounded = JSON.stringify(result, (_, v: unknown) => (typeof v === 'number' ? Math.round(v) : v));
  console.log(`perf (browser): ${rounded}`);
  expect.soft(opens.Today, '[UI-36] Today’s first open').toBeLessThan(BUDGET.today);
  for (const [name, ms] of Object.entries(opens)) expect.soft(ms, `${name}’s first open`).toBeLessThan(BUDGET.anyView);
  expect.soft(scroll.worstFrameMs, 'a frame of a fast scroll').toBeLessThan(BUDGET.scrollFrame);
  expect.soft(scroll.filledMs, 'the rows in view filled after a scroll').toBeLessThan(BUDGET.scrollFilled);
  expect(completeListMs, 'the probe saw the list laid out again').not.toBeNull();
  expect.soft(completeListMs ?? Infinity, 'a completion, to the list laid out again').toBeLessThan(BUDGET.completeList);
  expect.soft(completeMs, 'a completion, to the queue idle (B-59 brings it to the bar)').toBeLessThan(BUDGET.complete);
  expect.soft(addMs, 'a task added in All tasks, to the queue idle (P1)').toBeLessThan(BUDGET.add);
  if (!(await keepsNothing.isVisible())) { // only a browser that keeps no data has no start to time
    expect(startMs, 'the probe saw the first row').not.toBeNull();
    expect.soft(startMs ?? Infinity, 'a start, to the first row').toBeLessThan(BUDGET.start);
    expect.soft(settledMs ?? Infinity, 'a start, to its repairs and counts done').toBeLessThan(BUDGET.settled);
  }
  expect.soft(importMs, 'the import').toBeLessThan(BUDGET.import);
});
