// ADR 186 decision 4 (`npm run perf:sweep`): every command the palette offers, on a task and with none selected, run on
// the built app at 10,000 tasks in Chromium slowed 4 times (about an iPhone, with margin: D92), in the desktop's and the
// phone's arrangements; a main-thread task over 500 ms fails (about 125 ms in use), named by the command. Alone, one worker (ADR 051): measured
// beside other tests, it measures the load. Each command runs as the palette's Enter on it runs it (`onPick`), so the
// palette's own search is timed once, apart.
import { writeFileSync } from 'node:fs';
import type { CDPSession, Page } from '@playwright/test';
import type { BareCommandId } from '../../packages/core/src/commands/args';
import { CEILINGS_JUDGED_HERE, EMPTY_APP, expect, test } from '../e2e/support/fixtures';
import { largeExport } from '../e2e/support/dataset';
import { openViewByKey } from '../e2e/support/screens';
import { DRAWING_AFTER_IDLE_MS, hangMs } from '../e2e/support/timing';
import {
  doneOccurrence,
  middleGroupView,
  overTheList,
  paletteItems,
  repeatSelection,
  runCommands,
  runToIdle,
  selectFirstInTrash,
  selectFirstOrNone,
  typeQuickFilter,
  type SweepStep,
  undoVersion,
} from '../e2e/support/perf';
import { importFile } from '../e2e/support/import';
import { mod } from '../e2e/support/keys';
import { pickerOpen } from '../e2e/support/entry';
import { queueIdle } from '../e2e/support/queue';
import { screenTitle } from '../e2e/support/landmarks';
import { CEILING_LOG } from '../../apps/app/src/fault-log';
import { createDefaultRegistry } from '../../packages/core/src/commands/defaults';

/**
 * D92: a step's longest main-thread task at 4 times slower: 500 ms, about 125 ms in use (the owner, 2026-11-14: care about what is
 * grossly inefficient; it was 200, and three commands needed limits of their own for a few percent over). Work that grows
 * with the list still fails it by far: B-48's scans took seconds.
 */
const LONGEST_TASK_MS = 500; // every command under it since 2026-11-14 (R-480): Export, *Repeat…* and *Edit in the row* had limits of their own before; one over again gets its own, with the owner's yes (ADR 186)
const SLOWDOWN = 4;
const TASKS = 10_000;
/** B-94 (the owner, 2026-11-02): the longest a step may keep the queue busy, from the pick to its idle, at 10,000 tasks. */
const IDLE_MS = 2_000;
/**
 * B-94: the steps that write every task, over IDLE_MS by Evolu's own write (about 1 ms a row, the import's rate; our
 * queries 0.7–1.7 s of it: B-85, D92), excused by name with their undo and redo, at scale only; their times still printed.
 * B-101 (the owner, 2026-11-03: "excuse them by name"): their longest main-thread task (240–470 ms at 4 times slower,
 * 60–120 ms unslowed) and their jobs' ceilings (101 and 202 queries: their reads per IN_CHUNK) are excused with them.
 */
const WRITES_EVERY_TASK: ReadonlySet<BareCommandId> = new Set<BareCommandId>([
  'task.toggleComplete',
  'task.delete',
  'trash.empty',
  // B-96 (the owner, 2026-11-02: left as they are, "Working…" turning its ring): about 9 s on a fresh page, as Complete
  'task.markProcessed',
  'task.inboxYes',
  'task.inboxNo',
  'task.inboxFollow',
  'task.somedayYes',
  'task.somedayNo',
  'task.somedayFollow',
]);

/** From the page's start, every main-thread task over 50 ms (Chromium's `longtask`), for `longTasks` to read. */
async function watchLongTasks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { longTasks: number[] };
    w.longTasks = [];
    new PerformanceObserver((list) => list.getEntries().forEach((e) => w.longTasks.push(e.duration))).observe({
      type: 'longtask',
      buffered: true,
    });
  });
}
/** The long tasks seen since the last call, emptied. */
const longTasks = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const w = window as unknown as { longTasks: number[] };
    return w.longTasks.splice(0);
  });

/** Back to All tasks, the largest list, with nothing open: Escape until no dialog, picker, screen, pane over the list (the phone's) or field (the entry row, a rename) is in the way. */
async function toAllTasks(page: Page, selectFirst: boolean): Promise<void> {
  for (let i = 0; i < 4 && (await overTheList(page)); i++) {
    await page.keyboard.press('Escape');
    await queueIdle(page);
  }
  await openViewByKey(page, 7);
  await expect(screenTitle(page)).toHaveText('All tasks');
  await page.getByRole('tree').focus(); // the keys to the list, wherever a command left the focus
  await queueIdle(page);
  await selectFirstOrNone(page, selectFirst);
}

/** The commands the palette offers now: opens it, reads its items, closes it. */
async function offered(page: Page): Promise<{ id: BareCommandId; title: string }[]> {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  const items = await paletteItems(page);
  await page.keyboard.press('Escape');
  await queueIdle(page);
  return items;
}

/**
 * R-416 (the owner, 2026-11-14): each step is sampled by Chromium's profiler, coarsely, so it barely costs at 4 times slower,
 * and the profile of a step over its limit is kept beside the report, so a stray long task names its own stack.
 */
const PROFILE_SAMPLE_US = 10_000;
let profiler: CDPSession | null = null; // once the sweep's set-up is done

/** A step's two times: its longest main-thread task, until the queue is idle and its drawing done; and B-94's, from the pick to the queue's idle. Its profile, for `keepProfile`. */
interface Timed {
  longestMs: number;
  idleMs: number;
  profile?: unknown;
}

async function timed(page: Page, step: SweepStep): Promise<Timed> {
  await longTasks(page); // what came before is not this step's
  await profiler?.send('Profiler.start');
  const idleMs = Math.round(await runToIdle(page, step));
  await page.waitForTimeout(DRAWING_AFTER_IDLE_MS); // the frames after the queue, where its drawing runs
  const profile = profiler ? (await profiler.send('Profiler.stop')).profile : undefined;
  return { longestMs: Math.round(Math.max(0, ...(await longTasks(page)))), idleMs, ...(profile ? { profile } : {}) };
}

/** R-416: a step over `limit` keeps its profile as a `.cpuprofile` (Chrome's Performance panel opens it), named in the report. */
function keepProfile(t: Timed, limit: number, name: string): string | null {
  if (t.longestMs <= limit || t.profile === undefined) return null;
  const file = test.info().outputPath(`${name.replace(/[^\w.-]+/g, '-')}.cpuprofile`);
  writeFileSync(file, JSON.stringify(t.profile));
  return file;
}

/**
 * Runs `id` as the palette's Enter does; then, when it recorded an undo step (the history's version moved on: not its
 * toast, which on the phone can be gone before the queue is idle, R-364), its undo and its redo, each timed, and
 * undoes it again, so the next command finds the list as this one did. The palette's own Undo and Redo are these (`TIMED_WITH_EACH`).
 */
async function sweepOne(page: Page, id: BareCommandId): Promise<{ command: Timed; undo?: Timed; redo?: Timed }> {
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  const before = await undoVersion(page);
  const command = await timed(page, { kind: 'command', id });
  const done = await undoVersion(page);
  if (done === before) return { command };
  const undo = await timed(page, { kind: 'undo' });
  const undone = await undoVersion(page);
  expect.soft(undone, `${id}: its timed undo undid it (R-364)`).not.toBe(done);
  const redo = await timed(page, { kind: 'redo' });
  expect.soft(await undoVersion(page), `${id}: its timed redo redid it (R-364)`).not.toBe(undone);
  await runCommands(page, ['edit.undo']);
  return { command, undo, redo };
}

/** The palette's Undo and Redo: timed after each command that offers them, not on whatever the history holds. */
const TIMED_WITH_EACH = new Set<string>(['edit.undo', 'edit.redo']);

/** B-85: whether every task has been deleted, for the large Trash's context: once, before its first command. */
let everyTaskDeleted = false;

/**
 * Where the palette is opened: a task selected, none, a quick filter applied, the Trash with a deleted task selected, the
 * phone's selecting; then, at scale (B-85), every task selected and a Trash of thousands. A context with `again` times
 * once more the commands it offers that a context `again` names offered too and *nothing selected* didn't: those
 * that act on what is selected, derived from what the palette offers rather than listed.
 */
const CONTEXTS: {
  on: string;
  only?: 'phone';
  again?: readonly string[];
  atScale?: true;
  setUp: (page: Page) => Promise<void>;
  tearDown?: (page: Page) => Promise<void>;
}[] = [
  { on: 'a task', setUp: (page) => toAllTasks(page, true) },
  {
    on: 'a task in the Inbox', // R-370: ADR 195's *Mark processed* is offered only for a selection holding one; the large dataset has none
    setUp: async (page) => {
      await toAllTasks(page, true);
      await runCommands(page, ['task.inboxYes']);
    },
  },
  {
    on: 'a repeating task', // [CMD-58] *Skip this one* is offered only for a task with a repeat; the large dataset has none
    setUp: async (page) => {
      await toAllTasks(page, true);
      await repeatSelection(page, 'every day'); // again, before each command: already so, nothing written
    },
    tearDown: async (page) => {
      await toAllTasks(page, true);
      await repeatSelection(page, null); // the contexts after it as they were
    },
  },
  {
    on: 'a done occurrence', // [UI-103] *Open its series* is offered only for one; the large dataset has none
    setUp: async (page) => {
      await toAllTasks(page, false);
      await doneOccurrence(page, true);
    },
    tearDown: (page) => doneOccurrence(page, false), // every task open again for the contexts at scale
  },
  { on: 'nothing selected', setUp: (page) => toAllTasks(page, false) },
  {
    on: 'a task in Upcoming, grouped by its do date', // ADR 212's amendment (b): the group keys are offered only in a view grouped by a date or a choice property
    setUp: async (page) => {
      await toAllTasks(page, false);
      await openViewByKey(page, 3);
      await expect(screenTitle(page)).toHaveText('Upcoming');
      await selectFirstOrNone(page, true);
    },
  },
  {
    on: 'a quick filter', // [UI-59] *Save quick filter* is offered only while one is applied
    setUp: async (page) => {
      await toAllTasks(page, false);
      await runCommands(page, ['view.quickFilter']);
      await typeQuickFilter(page, 'Task 1');
      await page.getByRole('tree').focus();
    },
  },
  {
    on: 'a view of yours in the middle sidebar group', // [CMD-62] ADR 218: the group commands are offered only for a view in a group, up and down only between two
    setUp: async (page) => {
      await toAllTasks(page, false);
      await middleGroupView(page);
    },
  },
  {
    on: 'selecting',
    only: 'phone', // [UI-85] *Done selecting* is offered only while selecting, which only the phone's arrangement or a finger starts (D96; the sweep's desktop is a mouse)
    setUp: async (page) => {
      await toAllTasks(page, true);
      await runCommands(page, ['selection.start']);
    },
  },
  {
    on: 'the Trash, a deleted task selected', // [CMD-32] its commands are offered there alone
    setUp: async (page) => {
      await toAllTasks(page, true);
      await runCommands(page, ['task.delete', 'trash.open']);
      await selectFirstInTrash(page);
    },
  },
  {
    on: 'every task selected',
    again: ['a task', 'a task in the Inbox'],
    atScale: true, // B-85: Select all in All tasks, then what acts on a selection
    setUp: async (page) => {
      await toAllTasks(page, false);
      await runCommands(page, ['selection.all']);
    },
  },
  {
    on: 'the Trash after every task was deleted, a deleted branch selected',
    again: ['the Trash, a deleted task selected'],
    atScale: true, // B-85: Empty trash, Restore at scale (one branch per top-level task, every task below them); last, as it deletes every task
    setUp: async (page) => {
      await toAllTasks(page, false);
      await runCommands(page, everyTaskDeleted ? ['trash.open'] : ['selection.all', 'task.delete', 'trash.open']);
      await selectFirstInTrash(page);
      everyTaskDeleted = true; // each command it times is undone after, so the Trash stays as this left it
    },
  },
];

/** Palette commands the sweep can't reach, by the arrangements where it can't, each with its reason. */
const NOT_REACHED: Partial<Record<BareCommandId, readonly ('desktop' | 'phone')[]>> = {
  // by id: a command renamed or gone leaves an entry that doesn't compile (N3)
  // Offered only while this device syncs: the sweep's app has no relay.
  'sync.pause': ['desktop', 'phone'],
  'sync.resume': ['desktop', 'phone'],
  'sync.addDevice': ['desktop', 'phone'],
  'sync.remove': ['desktop', 'phone'],
  // [UI-81] Offered only while a new version waits: the tests block the service worker, and only the Mac's release build asks for one to download.
  'app.update': ['desktop', 'phone'],
  'app.downloadUpdate': ['desktop', 'phone'],
  'app.hideUpdate': ['desktop', 'phone'],
  // [UI-83] Offered only in the phone's arrangement (`ctx.phone`); *Select* and *Done selecting* also under a finger (`touchFirst`, D96), which the sweep's desktop (a mouse) isn't.
  'app.back': ['desktop'],
  'view.showViews': ['desktop'],
  'selection.start': ['desktop'],
  'selection.done': ['desktop'],
  // [CMD-50] The side pane's ×: the phone's panes are screens, which Back closes.
  'pane.close': ['phone'],
  // Offered on a view out of the sidebar; *Unpin from sidebar* is timed, and its undo, which pins it again, with it.
  'view.pin': ['desktop', 'phone'],
  // [VIEW-17] Offered on a pinned task's view while the task is in the Trash: the same restore as the Trash's *Restore*, timed there.
  'view.restoreTask': ['desktop', 'phone'],
};

test('ADR 186: every palette command at 10,000 tasks, Chromium 4 times slower: no main-thread task over 500 ms, none busy over 2 s (B-94)', async ({
  page,
}) => {
  test.setTimeout(hangMs(1_800_000));
  // B-101: this test judges the ceilings itself, the steps that write every task excused by name: not the fixture again
  test.info().annotations.push({ type: CEILINGS_JUDGED_HERE, description: 'perf:sweep (overCeilings, B-101)' });
  everyTaskDeleted = false; // each arrangement's run starts with every task
  await watchLongTasks(page);
  let running = 'the start';
  let runningExcused = false; // B-101: a step that writes every task, or a set-up at scale (the Trash's deletes every task)
  const overCeilings: string[] = []; // ADR 186 decision 2's ceilings, named by the command that ran (the fixture fails on them too)
  const excusedCeilings: string[] = [];
  page.on(
    'console',
    (m) =>
      void (
        m.type() === 'error' &&
        m.text().startsWith(CEILING_LOG) &&
        (runningExcused ? excusedCeilings : overCeilings).push(`${running}: ${m.text()}`)
      ),
  );
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('tree')).toBeFocused(); // started, in either arrangement
  await importFile(page, await largeExport(TASKS));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: PROFILE_SAMPLE_US });
  profiler = cdp;

  const results: { id?: string; command: string; on: string; longestMs: number; idleMs?: number; excused?: true }[] =
    [];
  // The palette's own search over every task: one word typed.
  await toAllTasks(page, true);
  await page.keyboard.press(`${mod}+k`);
  await pickerOpen(page, 'Command palette');
  await longTasks(page);
  await page.keyboard.insertText('task');
  await page.waitForTimeout(DRAWING_AFTER_IDLE_MS); // the search's frames
  results.push({ command: 'the palette’s search', on: 'a task', longestMs: Math.max(0, ...(await longTasks(page))) });

  const done = new Set<string>(TIMED_WITH_EACH);
  const arrangement = test.info().project.name === 'sweep-phone' ? 'phone' : 'desktop';
  const offeredOn = new Map<string, Set<string>>();
  const profiles: string[] = []; // R-416: each step over its limit, its profile
  for (const context of CONTEXTS.filter((c) => !c.only || c.only === arrangement)) {
    [running, runningExcused] = [`${context.on}: its set-up`, !!context.atScale];
    await context.setUp(page);
    const here = await offered(page);
    offeredOn.set(context.on, new Set(here.map((c) => c.id)));
    const again = (id: string) =>
      !!context.again?.some((on) => offeredOn.get(on)?.has(id)) &&
      !offeredOn.get('nothing selected')?.has(id) &&
      !TIMED_WITH_EACH.has(id);
    for (const c of here) {
      if (done.has(c.id) && !again(c.id)) continue;
      done.add(c.id);
      [running, runningExcused] = [`${context.on}: its set-up`, !!context.atScale];
      await context.setUp(page);
      const writesEvery = !!context.atScale && WRITES_EVERY_TASK.has(c.id);
      [running, runningExcused] = [c.id, writesEvery];
      const t = await sweepOne(page, c.id);
      const excused = writesEvery ? { excused: true as const } : {};
      const limit = writesEvery ? Infinity : LONGEST_TASK_MS;
      const kept = [
        keepProfile(t.command, limit, `${arrangement} ${context.on} ${c.id}`),
        t.undo &&
          keepProfile(t.undo, writesEvery ? Infinity : LONGEST_TASK_MS, `${arrangement} ${context.on} ${c.id} undo`),
        t.redo &&
          keepProfile(t.redo, writesEvery ? Infinity : LONGEST_TASK_MS, `${arrangement} ${context.on} ${c.id} redo`),
      ];
      profiles.push(...kept.filter((f): f is string => !!f));
      const { profile: _c, ...command } = t.command;
      results.push({ id: c.id, command: `${c.title} (${c.id})`, on: context.on, ...command, ...excused });
      if (t.undo)
        results.push({
          command: `its undo: ${c.title}`,
          on: context.on,
          longestMs: t.undo.longestMs,
          idleMs: t.undo.idleMs,
          ...excused,
        });
      if (t.redo)
        results.push({
          command: `its redo: ${c.title}`,
          on: context.on,
          longestMs: t.redo.longestMs,
          idleMs: t.redo.idleMs,
          ...excused,
        });
    }
    [running, runningExcused] = [`${context.on}: its tear-down`, false];
    await context.tearDown?.(page);
  }
  // Every command the palette can list was run here, or isn't offered in this arrangement for a reason given.
  const notRun = createDefaultRegistry()
    .paletteCommands()
    .map((c) => c.id)
    .filter((id) => !done.has(id) && !NOT_REACHED[id]?.includes(arrangement));
  expect.soft(notRun, 'palette commands neither swept nor excused (NOT_REACHED)').toEqual([]);
  // R-370: a command excused at scale is also timed once where it is judged, or a regression on one task passes unseen.
  const judged = new Set(results.filter((r) => !r.excused).map((r) => r.id));
  const onlyExcused = [...WRITES_EVERY_TASK].filter((id) => done.has(id) && !judged.has(id));
  expect.soft(onlyExcused, 'commands timed only where they are excused (WRITES_EVERY_TASK)').toEqual([]);
  const line = (ms: number, r: (typeof results)[number]) =>
    `  ${ms} ms  ${r.command}, on ${r.on}${r.excused ? ' (excused: writes every task)' : ''}`;
  const longest = [...results]
    .sort((a, b) => b.longestMs - a.longestMs)
    .slice(0, 15)
    .map((r) => line(r.longestMs, r));
  const busiest = results
    .filter((r) => r.idleMs !== undefined)
    .sort((a, b) => b.idleMs! - a.idleMs!)
    .slice(0, 15)
    .map((r) => line(r.idleMs!, r));
  console.log(
    `perf:sweep (${test.info().project.name}): ${results.length} commands; the longest tasks:\n${longest.join('\n')}\nthe longest from the pick to the queue's idle (B-94):\n${busiest.join('\n')}`,
  );
  expect(results.length, 'the palette offered commands').toBeGreaterThan(20);
  if (profiles.length)
    console.log(
      `perf:sweep: the profiles of the steps over their limits (R-416; open in Chrome's Performance panel):\n  ${profiles.join('\n  ')}`,
    );
  if (excusedCeilings.length)
    console.log(
      `perf:sweep: jobs over their ceilings, excused (B-101: writes every task):\n  ${excusedCeilings.join('\n  ')}`,
    );
  expect.soft(overCeilings, 'jobs over their ceilings, by the command run (and undone) when they ran').toEqual([]);
  for (const r of results.filter((x) => !x.excused))
    expect
      .soft(r.longestMs, `${r.command}, on ${r.on}: its longest main-thread task`)
      .toBeLessThanOrEqual(LONGEST_TASK_MS);
  for (const r of results.filter((x) => x.idleMs !== undefined && !x.excused))
    expect
      .soft(r.idleMs, `${r.command}, on ${r.on}: from the pick to the queue's idle (B-94)`)
      .toBeLessThanOrEqual(IDLE_MS);
});
