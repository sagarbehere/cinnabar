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
import { createDefaultRegistry } from '../../packages/core/src/commands/defaults';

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
    if (s.kind === 'command') await h.__cinnabar.onPick(s); // its turn in the queue, as Enter's
    else if (s.kind === 'undo') await h.__cinnabar.run('edit.undo', { version: h.__cinnabar.state.toast?.undoVersion as number }); // its toast's Undo
    else await h.__cinnabar.run('edit.redo');
    await h.__cinnabar.idle(); // and what it queued after it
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
  await withHooks(page, async (h) => { await h.__cinnabar.run('edit.undo'); await h.__cinnabar.idle(); });
  return { command, undo, redo };
}

/** The palette's Undo and Redo: timed after each command that offers them, not on whatever the history holds. */
const TIMED_WITH_EACH = new Set<string>(['edit.undo', 'edit.redo']);

/** B-85: whether every task has been deleted, for the large Trash's context: once, before its first command. */
let everyTaskDeleted = false;

/**
 * Where the palette is opened: a task selected, none, a quick filter applied, the Trash with a deleted task selected, the
 * phone's selecting; then, at scale (B-85), every task selected and a Trash of thousands. A context with `again` times
 * once more the commands it offers that the context `again` names offered too and *nothing selected* didn't: those
 * that act on what is selected, derived from what the palette offers rather than listed.
 */
const CONTEXTS: { on: string; only?: 'phone'; again?: string; setUp: (page: Page) => Promise<void> }[] = [
  { on: 'a task', setUp: (page) => toAllTasks(page, true) },
  { on: 'nothing selected', setUp: (page) => toAllTasks(page, false) },
  {
    on: 'a quick filter', // [UI-59] *Save quick filter* is offered only while one is applied
    setUp: async (page) => {
      await toAllTasks(page, false);
      await withHooks(page, async (h) => {
        await h.__cinnabar.run('view.quickFilter');
        await h.__cinnabar.quick.type('Task 1');
        await h.__cinnabar.idle();
      });
      await page.getByRole('tree').focus();
    },
  },
  {
    on: 'selecting', only: 'phone', // [UI-85] *Done selecting* is offered only while selecting, which only the phone's arrangement or a finger starts (D96; the sweep's desktop is a mouse)
    setUp: async (page) => {
      await toAllTasks(page, true);
      await withHooks(page, async (h) => {
        await h.__cinnabar.run('selection.start');
        await h.__cinnabar.idle();
      });
    },
  },
  {
    on: 'the Trash, a deleted task selected', // [CMD-32] its commands are offered there alone
    setUp: async (page) => {
      await toAllTasks(page, true);
      await withHooks(page, async (h) => {
        await h.__cinnabar.run('task.delete');
        await h.__cinnabar.run('trash.open');
        await h.__cinnabar.idle();
        const first = h.__cinnabar.state.trash.items[0]?.id;
        if (!first) throw new Error('the Trash is empty after a task was deleted'); // review note N1 of 48fec02
        h.__cinnabar.trashActions.select(first);
        await h.__cinnabar.idle();
      });
    },
  },
  {
    on: 'every task selected', again: 'a task', // B-85: Select all in All tasks, then what acts on a selection
    setUp: async (page) => {
      await toAllTasks(page, false);
      await withHooks(page, async (h) => {
        await h.__cinnabar.run('selection.all');
        await h.__cinnabar.idle();
      });
    },
  },
  {
    on: 'the Trash after every task was deleted, a deleted branch selected', again: 'the Trash, a deleted task selected', // B-85: Empty trash, Restore at scale (one branch per top-level task, every task below them); last, as it deletes every task
    setUp: async (page) => {
      await toAllTasks(page, false);
      await withHooks(page, async (h, deleteAll) => {
        if (deleteAll) {
          await h.__cinnabar.run('selection.all');
          await h.__cinnabar.run('task.delete');
        }
        await h.__cinnabar.run('trash.open');
        await h.__cinnabar.idle();
        const first = h.__cinnabar.state.trash.items[0]?.id;
        if (!first) throw new Error('the Trash is empty after every task was deleted');
        h.__cinnabar.trashActions.select(first);
        await h.__cinnabar.idle();
      }, !everyTaskDeleted);
      everyTaskDeleted = true; // each command it times is undone after, so the Trash stays as this left it
    },
  },
];

/** Palette commands the sweep can't reach, by the arrangements where it can't, each with its reason. */
const NOT_REACHED: Partial<Record<BareCommandId, readonly ('desktop' | 'phone')[]>> = { // by id: a command renamed or gone leaves an entry that doesn't compile (N3)
  // Offered only while this device syncs: the sweep's app has no relay.
  'sync.pause': ['desktop', 'phone'], 'sync.resume': ['desktop', 'phone'], 'sync.addDevice': ['desktop', 'phone'], 'sync.remove': ['desktop', 'phone'],
  // [UI-81] Offered only while a new version waits: the tests block the service worker.
  'app.update': ['desktop', 'phone'], 'app.hideUpdate': ['desktop', 'phone'],
  // [UI-83] Offered only in the phone's arrangement (`ctx.phone`); *Select* and *Done selecting* also under a finger (`touchFirst`, D96), which the sweep's desktop (a mouse) isn't.
  'app.back': ['desktop'], 'view.showViews': ['desktop'], 'selection.start': ['desktop'], 'selection.done': ['desktop'],
  // [CMD-50] The side pane's ×: the phone's panes are screens, which Back closes.
  'pane.close': ['phone'],
  // Offered on a view out of the sidebar; *Unpin from sidebar* is timed, and its undo, which pins it again, with it.
  'view.pin': ['desktop', 'phone'],
  // [VIEW-17] Offered on a pinned task's view while the task is in the Trash: the same restore as the Trash's *Restore*, timed there.
  'view.restoreTask': ['desktop', 'phone'],
};

test('ADR 186: every palette command at 10,000 tasks, Chromium 4 times slower: no main-thread task over 200 ms', async ({ page }) => {
  test.setTimeout(1_800_000);
  everyTaskDeleted = false; // each arrangement's run starts with every task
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

  const done = new Set<string>(TIMED_WITH_EACH);
  const arrangement = test.info().project.name === 'sweep-phone' ? 'phone' : 'desktop';
  const offeredOn = new Map<string, Set<string>>();
  for (const context of CONTEXTS.filter((c) => !c.only || c.only === arrangement)) {
    await context.setUp(page);
    const here = await offered(page);
    offeredOn.set(context.on, new Set(here.map((c) => c.id)));
    const again = (id: string) => !!context.again && !!offeredOn.get(context.again)?.has(id) && !offeredOn.get('nothing selected')?.has(id) && !TIMED_WITH_EACH.has(id);
    for (const c of here) {
      if (done.has(c.id) && !again(c.id)) continue;
      done.add(c.id);
      running = c.id;
      await context.setUp(page);
      const t = await sweepOne(page, c.id);
      results.push({ command: `${c.title} (${c.id})`, on: context.on, longestMs: t.command });
      if (t.undo !== undefined) results.push({ command: `its undo: ${c.title}`, on: context.on, longestMs: t.undo });
      if (t.redo !== undefined) results.push({ command: `its redo: ${c.title}`, on: context.on, longestMs: t.redo });
    }
  }
  // Every command the palette can list was run here, or isn't offered in this arrangement for a reason given.
  const notRun = createDefaultRegistry().paletteCommands().map((c) => c.id).filter((id) => !done.has(id) && !NOT_REACHED[id]?.includes(arrangement));
  expect.soft(notRun, 'palette commands neither swept nor excused (NOT_REACHED)').toEqual([]);
  results.sort((a, b) => b.longestMs - a.longestMs);
  console.log(`perf:sweep (${test.info().project.name}): ${results.length} commands; the longest tasks:\n${results.slice(0, 15).map((r) => `  ${r.longestMs} ms  ${r.command}, on ${r.on}`).join('\n')}`);
  expect(results.length, 'the palette offered commands').toBeGreaterThan(20);
  expect.soft(overCeilings, 'jobs over their ceilings, by the command run (and undone) when they ran').toEqual([]);
  for (const r of results) expect.soft(r.longestMs, `${r.command}, on ${r.on}: its longest main-thread task`).toBeLessThanOrEqual(LONGEST_TASK_MS);
});
