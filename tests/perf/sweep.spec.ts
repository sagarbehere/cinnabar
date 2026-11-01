// ADR 186 decision 4 (`npm run perf:sweep`): every command the palette offers, on a task and with none selected, run on
// the built app at 10,000 tasks in Chromium slowed 4 times (about an iPhone, with margin: D92), in the desktop's and the
// phone's arrangements; a main-thread task over 200 ms fails, named by the command. Alone, one worker (ADR 051): measured
// beside other tests, it measures the load. Each command runs as the palette's Enter on it runs it (`onPick`), so the
// palette's own search is timed once, apart.
import type { Page } from '@playwright/test';
import type { BareCommandId } from '../../packages/core/src/commands/args';
import { EMPTY_APP, expect, test } from '../e2e/support/fixtures';
import { largeExport } from '../e2e/support/dataset';
import { withHooks } from '../e2e/support/hooks';
import { importFile } from '../e2e/support/import';
import { mod } from '../e2e/support/keys';
import { pickerOpen } from '../e2e/support/entry';
import { queueIdle } from '../e2e/support/queue';
import { screenTitle } from '../e2e/support/landmarks';
import { CEILING_LOG } from '../../apps/app/src/fault-log';

/** D92: the longest main-thread task a command may cause, at 4 times slower. */
const LONGEST_TASK_MS = 200;
const SLOWDOWN = 4;
const TASKS = 10_000;
/** How long after a command's queue is idle its drawing may still run: a frame or two, slowed. */
const AFTER_MS = 500;

/** From the page's start, every main-thread task over 50 ms (Chromium's `longtask`), for `longTasks` to read. */
async function watchLongTasks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { longTasks: number[] };
    w.longTasks = [];
    new PerformanceObserver((list) => list.getEntries().forEach((e) => w.longTasks.push(e.duration))).observe({ type: 'longtask', buffered: true });
  });
}
/** The long tasks seen since the last call, emptied. */
const longTasks = (page: Page): Promise<number[]> => page.evaluate(() => {
  const w = window as unknown as { longTasks: number[] };
  return w.longTasks.splice(0);
});

/** Back to All tasks, the largest list, with nothing open: Escape until no dialog, picker, screen, pane over the list (the phone's) or field (the entry row, a rename) is in the way. */
async function toAllTasks(page: Page, selectFirst: boolean): Promise<void> {
  for (let i = 0; i < 4 && (await withHooks(page, (h) => !!h.__cinnabar.state.picker || h.__cinnabar.shown.value !== 'list' || !!document.querySelector('[role=dialog],[role=alertdialog],[role=menu]') || !!document.activeElement?.matches('input,textarea,[contenteditable]') || !document.querySelector('[role=tree]')?.checkVisibility())); i++) {
    await page.keyboard.press('Escape');
    await queueIdle(page);
  }
  await page.keyboard.press(`${mod}+7`);
  await expect(screenTitle(page)).toHaveText('All tasks');
  await page.getByRole('tree').focus(); // the keys to the list, wherever a command left the focus
  await queueIdle(page);
  await withHooks(page, async (h, first) => {
    const id = h.__cinnabar.listRows.value.find((r) => r.kind === 'task')?.id;
    if (first && id) h.__cinnabar.select(id, 'replace');
    if (!first) h.__cinnabar.state.selection.forEach((selected) => h.__cinnabar.select(selected, 'toggle'));
    await h.__cinnabar.idle();
  }, selectFirst);
}

/** The commands the palette offers now: opens it, reads its items, closes it. */
async function offered(page: Page): Promise<{ id: BareCommandId; title: string }[]> {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  const items: { id: BareCommandId; title: string }[] = await withHooks(page, (h) => (h.__cinnabar.pickerProps()?.items ?? []).flatMap((i) => ('pick' in i && i.pick.kind === 'command' ? [{ id: i.pick.id, title: i.label }] : [])));
  await page.keyboard.press('Escape');
  await queueIdle(page);
  return items;
}

/** What the sweep runs and times: a command as the palette's Enter runs it, or the undo or redo after it. */
type Step = { kind: 'command'; id: BareCommandId } | { kind: 'undo' } | { kind: 'redo' };

/** The longest main-thread task while `step` runs, until the queue is idle and its drawing done. */
async function longestOf(page: Page, step: Step): Promise<number> {
  await longTasks(page); // what came before is not this step's
  await withHooks(page, async (h, s) => {
    if (s.kind === 'command') void h.__cinnabar.onPick(s); // ends at its turn, as Enter's does; idle waits for it
    else if (s.kind === 'undo') void h.__cinnabar.run('edit.undo', { version: h.__cinnabar.state.toast?.undoVersion as number }); // its toast's Undo
    else void h.__cinnabar.run('edit.redo');
    await h.__cinnabar.idle();
  }, step);
  await page.waitForTimeout(AFTER_MS); // e2e-wait-literal: the frames after the queue, where its drawing runs
  return Math.round(Math.max(0, ...(await longTasks(page))));
}

/**
 * Runs `id` as the palette's Enter does; then, when it offers an Undo (its toast's, not one already showing: the
 * import's would undo every task), its undo and its redo, each timed, and undoes it again, so the next command finds
 * the list as this one did. The palette's own Undo and Redo are these (`TIMED_WITH_EACH`).
 */
async function sweepOne(page: Page, id: BareCommandId): Promise<{ command: number; undo?: number; redo?: number }> {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  const before = await withHooks(page, (h) => h.__cinnabar.state.toast?.undoVersion);
  const command = await longestOf(page, { kind: 'command', id });
  const offered = await withHooks(page, (h) => h.__cinnabar.state.toast?.undoVersion);
  if (offered === undefined || offered === before) return { command };
  const undo = await longestOf(page, { kind: 'undo' });
  const redo = await longestOf(page, { kind: 'redo' });
  await withHooks(page, async (h) => { void h.__cinnabar.run('edit.undo'); await h.__cinnabar.idle(); });
  return { command, undo, redo };
}

/** The palette's Undo and Redo: timed after each command that offers them, not on whatever the history holds. */
const TIMED_WITH_EACH = new Set<string>(['edit.undo', 'edit.redo']);

test('ADR 186: every palette command at 10,000 tasks, Chromium 4 times slower: no main-thread task over 200 ms', async ({ page }) => {
  test.setTimeout(1_800_000);
  await watchLongTasks(page);
  let running = 'the start';
  const overCeilings: string[] = []; // ADR 186 decision 2's ceilings, named by the command that ran (the fixture fails on them too)
  page.on('console', (m) => void (m.type() === 'error' && m.text().startsWith(CEILING_LOG) && overCeilings.push(`${running}: ${m.text()}`)));
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('tree')).toBeFocused(); // started, in either arrangement
  await importFile(page, await largeExport(TASKS));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });

  const results: { command: string; on: string; longestMs: number }[] = [];
  // The palette's own search over every task: one word typed.
  await toAllTasks(page, true);
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await longTasks(page);
  await page.keyboard.insertText('task');
  await page.waitForTimeout(AFTER_MS); // e2e-wait-literal: the search's frames
  results.push({ command: 'the palette’s search', on: 'a task', longestMs: Math.max(0, ...(await longTasks(page))) });

  const done = new Set<string>();
  for (const selectFirst of [true, false]) {
    await toAllTasks(page, selectFirst);
    for (const c of await offered(page)) {
      if (done.has(c.id) || TIMED_WITH_EACH.has(c.id)) continue;
      done.add(c.id);
      running = c.id;
      await toAllTasks(page, selectFirst);
      const on = selectFirst ? 'a task' : 'nothing selected';
      const t = await sweepOne(page, c.id);
      results.push({ command: `${c.title} (${c.id})`, on, longestMs: t.command });
      if (t.undo !== undefined) results.push({ command: `its undo: ${c.title}`, on, longestMs: t.undo });
      if (t.redo !== undefined) results.push({ command: `its redo: ${c.title}`, on, longestMs: t.redo });
    }
  }
  results.sort((a, b) => b.longestMs - a.longestMs);
  console.log(`perf:sweep (${test.info().project.name}): ${results.length} commands; the longest tasks:\n${results.slice(0, 15).map((r) => `  ${r.longestMs} ms  ${r.command}, on ${r.on}`).join('\n')}`);
  expect(results.length, 'the palette offered commands').toBeGreaterThan(20);
  expect.soft(overCeilings, 'jobs over their ceilings, by the command run (and undone) when they ran').toEqual([]);
  for (const r of results) expect.soft(r.longestMs, `${r.command}, on ${r.on}: its longest main-thread task`).toBeLessThanOrEqual(LONGEST_TASK_MS);
});
