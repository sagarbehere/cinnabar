// [UI-36] on the real stack (B-48): the built web app on Evolu, in the browser, with 10,000 tasks at depth 8, imported as
// a person would. It measures what a person waits for: the import, the first open of each view (Evolu answers a repeat
// from its cache, so only a first open, or one after a change, costs), a completion, and a start. Alone, one worker
// (`npm run perf:browser`, ADR 051, ADR 178): measured beside other tests, it measures the load.
import { arch, platform } from 'node:os';
import { measuresBudgets } from '../../scripts/lib/machine-reach';
import type { Page } from '@playwright/test';
import { EMPTY_APP, expect, test } from '../e2e/support/fixtures';
import { largeExport, PLAIN_WORD, REPEATING_WORD } from '../e2e/support/dataset';
import {
  commandToIdle,
  doneCopies,
  flickThroughList,
  selectAllNarrowed,
  timedViewOpen,
  watchListLaidOut,
} from '../e2e/support/perf';
import { importFile } from '../e2e/support/import';
import { queueIdle } from '../e2e/support/queue';
import { entryRow, filterBy } from '../e2e/support/entry';
import { listRowCount, row } from '../e2e/support/rows';
import { screenTitle } from '../e2e/support/landmarks';
import { BANNER_TEXT } from '../../packages/core/src/problems';
import { LARGE_DUE_MINUTE } from '../../packages/core/src/seed';
import { openViewByKey } from '../e2e/support/screens';
import { hangMs, within } from '../e2e/support/timing';

const onAppleSilicon = measuresBudgets({ platform: platform(), arch: arch() }); // ADR 205's amendment: the run's record says so
/**
 * ADR 178: the budgets on an M-series Mac, each about twice what is measured, so what a person would feel fails (a scan
 * of the list per row, as the fixes found: seconds) and a few percent of a busy machine doesn't (the owner, 2026-11-14:
 * "we should care about something that is grossly inefficient"). Measured 2026-11-14: Today's first open 145–160 ms
 * ([UI-36]), any view's up to 190, a completion to the list laid out 336–361 and to the queue's idle 603–635, a task
 * added in All tasks 462–482 (5–8 s before the iPhone check's P1), the start 460.
 */
const BUDGET = {
  today: 300,
  anyView: 400,
  completeList: 700,
  complete: 1_300,
  add: 1_000,
  start: 1_000,
  settled: 2_000,
  import: 30_000,
  scrollFrame: 60,
  scrollFilled: 250,
};
const VIEWS = [
  ['3', 'Upcoming'],
  ['4', 'Anytime'],
  ['5', 'Someday'],
  ['1', 'Inbox'],
  ['2', 'Today'],
] as const;

test('[UI-36] at 10,000 tasks on Evolu in the browser: opening a view, a completion, a start', async ({
  page,
}, info) => {
  // Its budgets are an M-series Mac's; elsewhere (the VPS) the import alone may outlast the import helper's wait.
  test.skip(!onAppleSilicon, 'the browser budget is defined for an M-series Mac (docs/spec/ui.md [UI-36])');
  test.setTimeout(hangMs(600_000));
  const file = await largeExport(10_000);
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
  let t = performance.now();
  await importFile(page, file);
  const importMs = performance.now() - t;
  await page.keyboard.press('Escape'); // back to the list
  await queueIdle(page);

  const open = (key: string) => timedViewOpen(page, key); // the key, its job and the next frame, in the page
  const opens: Record<string, number> = {};
  for (const [key, name] of VIEWS) {
    opens[name] = await open(key);
    await expect(screenTitle(page)).toHaveText(name);
  }
  expect(await listRowCount(page, 'Today')).toBeGreaterThan(0); // the last of VIEWS opened

  // A completion in Today, until its refresh is done: of a task with no subtasks, which completes at once ([TREE-11]
  // asks about one with open subtasks, and the question alone is no completion).
  // Two times: until the list is laid out again (what a person waits for: the outline's identity changes, in the
  // page), and until the queue is idle (the rows in view, the counts and the repairs the change set off come after it).
  // [VIEW-20] Today opens on its "At a set time" section, whose rows are flat (no chevron, whatever is below them): one there with no
  // open subtasks (no count chip, [UI-10]), which lingers in place as it completes
  const leaf = page.locator('[role=tree] [role=treeitem][id$="-at-a-time"]:not(:has(.count))').first();
  const title = (await leaf.locator('.title').textContent()) ?? '';
  await watchListLaidOut(page);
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
  const scroll = await flickThroughList(page);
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
  await expect(rows.or(keepsNothing).first()).toBeVisible(within(120_000));
  let startMs: number | null = null; // to the first rows: what a person waits for (ADR 181)
  let settledMs: number | null = null; // to the queue's end: the repairs and the counts after the list
  if (await rows.isVisible()) {
    await queueIdle(page);
    settledMs = performance.now() - t;
    startMs = await page.evaluate(() => (window as unknown as { firstRowAt?: number }).firstRowAt ?? null);
  }

  const result = {
    browser: info.project.name,
    importMs,
    opens,
    scroll,
    completeListMs,
    completeMs,
    addMs,
    startMs,
    settledMs,
  };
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
  if (!(await keepsNothing.isVisible())) {
    // only a browser that keeps no data has no start to time
    expect(startMs, 'the probe saw the first row').not.toBeNull();
    expect.soft(startMs ?? Infinity, 'a start, to the first row').toBeLessThan(BUDGET.start);
    expect.soft(settledMs ?? Infinity, 'a start, to its repairs and counts done').toBeLessThan(BUDGET.settled);
  }
  expect.soft(importMs, 'the import').toBeLessThan(BUDGET.import);
});

/** ADR 200 decision 13 (ADR 186's bar): a minute's tick, from the minute to its chips redrawn. */
const TICK_BUDGET_MS = 200;
/** The minute after the seed's most common due time today: its chips turn red, and its tasks join `due < now`. */
const PAST_FROM = Date.parse(LARGE_DUE_MINUTE) + 60_000;

/**
 * Today at 10,000 tasks on the browser's clock, which the app's follows (APP_OWN_CLOCK's way): ten minutes before PAST_FROM, so
 * the set-up stays before it, `narrow` typed into the quick filter; then up to two seconds before the minute, a minute at a time
 * with the queue idle after each, as time passes (today.spec.ts).
 */
async function todayBeforeTheMinute(page: Page, narrow?: string): Promise<void> {
  const file = await largeExport(10_000);
  await page.clock.install({ time: new Date(PAST_FROM - 10 * 60_000) });
  await page.addInitScript(() => {
    const w = window as unknown as { longTasks: number[] };
    w.longTasks = [];
    if (PerformanceObserver.supportedEntryTypes.includes('longtask'))
      new PerformanceObserver((l) => l.getEntries().forEach((e) => w.longTasks.push(e.duration))).observe({
        type: 'longtask',
      });
  });
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
  await importFile(page, file);
  await page.keyboard.press('Escape');
  await openViewByKey(page, 2);
  await expect(screenTitle(page)).toHaveText('Today');
  if (narrow) await filterBy(page, narrow);
  await queueIdle(page);
  for (
    let now = await page.evaluate(() => Date.now());
    now < PAST_FROM - 2_000;
    now = await page.evaluate(() => Date.now())
  ) {
    await page.clock.runFor(Math.min(60_000, PAST_FROM - 2_000 - now));
    await queueIdle(page);
  }
}

/** Past the minute: its timer, its job and the frames that draw what it changed; how long it took, and its longest main-thread task. */
async function pastTheMinute(page: Page): Promise<{ ms: number; longestTaskMs: number }> {
  await page.evaluate(() => void (window as unknown as { longTasks: number[] }).longTasks.splice(0));
  const t = performance.now();
  await page.clock.runFor(4_000);
  await queueIdle(page);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const ms = performance.now() - t;
  return {
    ms,
    longestTaskMs: await page.evaluate(() => Math.max(0, ...(window as unknown as { longTasks: number[] }).longTasks)),
  };
}

test('[UI-100] at 10,000 tasks, a minute’s tick in Today turns the chips due at the minute before red, within 200 ms', async ({
  page,
}, info) => {
  test.skip(!onAppleSilicon, 'the browser budget is defined for an M-series Mac (docs/spec/ui.md [UI-100])');
  test.setTimeout(hangMs(300_000));
  await todayBeforeTheMinute(page);
  const red = page.getByRole('treeitem').locator('.chip.red');
  const redBefore = await red.count();
  const { ms: tickMs, longestTaskMs } = await pastTheMinute(page);
  const redAfter = await red.count();

  console.log(
    `perf (browser, the minute): ${JSON.stringify({ browser: info.project.name, tickMs: Math.round(tickMs), longestTaskMs: Math.round(longestTaskMs), redBefore, redAfter })}`,
  );
  expect(redAfter, 'chips in view turned red at the minute').toBeGreaterThan(redBefore);
  expect.soft(tickMs, 'a minute’s tick, to its chips drawn').toBeLessThan(TICK_BUDGET_MS);
  expect.soft(longestTaskMs, 'a minute’s tick: its longest main-thread task (Chromium)').toBeLessThan(TICK_BUDGET_MS);
});

test('[UI-100] [FILT-22] at 10,000 tasks, a list naming now is read again at the minute: the tasks due at the minute before join it, drawn within 200 ms', async ({
  page,
}, info) => {
  test.skip(!onAppleSilicon, 'the browser budget is defined for an M-series Mac (docs/spec/ui.md [UI-100])');
  test.setTimeout(hangMs(300_000));
  await todayBeforeTheMinute(page, 'open & due < now'); // Today narrowed to what is past its time
  const before = await listRowCount(page, 'Today');
  const { ms: requeryMs, longestTaskMs } = await pastTheMinute(page);
  const after = await listRowCount(page, 'Today');

  console.log(
    `perf (browser, the minute's re-query): ${JSON.stringify({ browser: info.project.name, requeryMs: Math.round(requeryMs), longestTaskMs: Math.round(longestTaskMs), before, after })}`,
  );
  expect(after, 'the tasks due at the minute before joined the list at the minute (R-405)').toBeGreaterThan(before);
  expect.soft(requeryMs, 'a minute’s re-query of a list naming now, to its rows drawn').toBeLessThan(TICK_BUDGET_MS);
  expect.soft(longestTaskMs, 'the re-query: its longest main-thread task (Chromium)').toBeLessThan(TICK_BUDGET_MS);
});

/** ADR 200 decision 36: how many tasks of each kind are completed at once. */
const AT_ONCE = 1_000;
/**
 * About twice what was measured on 2026-11-11 (Chromium 6.8 s, WebKit 1.1 s; plain ones 1.85 s and 0.5 s): Evolu's write, about
 * 1.8 ms a row in Chromium, of 3,828 rows (the copies with their tags and values) against 1,000. Core's reads, per `IN_CHUNK`, are
 * guarded by query count in `operations/tasks.test.ts` (a copy under each of many parents).
 */
const AT_ONCE_BUDGET_MS = 14_000;

test('[DATA-17] [DATA-57] at 10,000 tasks, 1,000 recurring tasks completed at once beside 1,000 plain ones (ADR 200 decision 36)', async ({
  page,
}, info) => {
  test.skip(!onAppleSilicon, 'the browser budget is defined for an M-series Mac (docs/spec/ui.md [UI-36])');
  test.setTimeout(hangMs(600_000));
  const file = await largeExport(10_000, { repeating: AT_ONCE });
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('button', { name: 'Inbox' })).toBeVisible();
  await importFile(page, file);
  await page.keyboard.press('Escape');
  await timedViewOpen(page, '7');
  await expect(screenTitle(page)).toHaveText('All tasks');
  await queueIdle(page);

  const ms: Record<string, number> = {};
  for (const [kind, word] of [
    ['plain', PLAIN_WORD],
    ['repeating', REPEATING_WORD],
  ] as const) {
    await page.keyboard.press('f');
    expect(await selectAllNarrowed(page, word), `the ${kind} tasks selected`).toBe(AT_ONCE);
    ms[kind] = await commandToIdle(page, 'task.toggleComplete'); // X, to the queue idle
    await page.keyboard.press('Escape'); // the quick filter closed
    await queueIdle(page);
  }
  const copies = await doneCopies(page);
  console.log(
    `perf (browser, ${AT_ONCE} completed at once): ${JSON.stringify({ browser: info.project.name, plainMs: Math.round(ms.plain!), repeatingMs: Math.round(ms.repeating!), copies })}`,
  );
  expect(copies, 'one copy per recurring task completed').toBe(AT_ONCE);
  expect
    .soft(ms.repeating!, `${AT_ONCE} recurring tasks completed at once, to the queue idle`)
    .toBeLessThan(AT_ONCE_BUDGET_MS);
});
