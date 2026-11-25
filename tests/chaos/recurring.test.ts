import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { parseFilter } from '@cinnabar/filter';
import { afterEach, describe, expect, it } from 'vitest';
import { doneCopyId } from '../../packages/core/src/ids';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import {
  completeTasks,
  deleteTasks,
  moveToView,
  reopenTasks,
  updateTask,
} from '../../packages/core/src/operations/tasks';
import { removeRepeat, setRepeat, skipOccurrence } from '../../packages/core/src/operations/repeats';
import { restoreTask } from '../../packages/core/src/operations/trash';
import { createView } from '../../packages/core/src/operations/views';
import type { ChangeSet, Tx } from '../../packages/core/src/tx';
import { repeatStored, runOp, storedRows } from '../../packages/core/src/testing';
import {
  checkConverged,
  devicesOf,
  generator,
  LONG,
  openReplicas,
  randomTime,
  rounds,
  seedTotals,
  SEEDS,
  step,
  tallied,
  trashed,
  undoLast,
  type Device,
  type Random,
  type Replicas,
  type Tally,
} from './kit';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// [DATA-59] [DATA-60] The chaos test with recurring tasks (ADR 156, ADR 200 decision 28; R-449): three devices, each in
// its own zone, go offline and online at random while they complete, skip, undo, drop and edit a few daily series and
// their subtasks, set and remove their repeats, change their times, and delete and restore their done copies. All online
// and repaired, they must agree as every chaos test does, and: only the series repeat, each one live task; every live
// copy is one some device's step wrote, done, its id the one its columns make, no two sharing their columns.

const ROUNDS = LONG ? 80 : 20;
const SERIES = 3;
const PHRASES = ['every day', 'every 2 days', 'every Mon', 'every weekday'];

interface World {
  series: string[];
  steps: string[];
  /** A view whose rules complete a task and tag it ([DROP-13]: a series dropped there moves forward, the tag on its copy). */
  doneView: string;
  /** Every done copy some step wrote, by id. */
  copies: Set<string>;
}

/** The step's label, which reads its changes: the ids of the done copies it wrote go to `copies`. */
const copying =
  (w: World, label: string) =>
  (set: ChangeSet): string => {
    for (const r of set.rows) if (r.table === 'task' && (r.after.repeat_of ?? r.original.repeat_of)) w.copies.add(r.id);
    return label;
  };
const stepOn = (d: Device, w: World, name: string, write: (tx: Tx) => Promise<unknown>) =>
  step(d, copying(w, name), write);
/** The live done copies on `d` (a series' own, not a subtask's), so a delete takes a copy's whole branch. */
const liveCopies = async (d: Device) =>
  (await storedRows(d.core, 'task'))
    .filter((row) => row.repeat_of && !row.copy_of && lifecycleOf(row) === 'live')
    .map((row) => String(row.id));
const day = (r: Random) => `2026-09-${String(24 + r.below(7)).padStart(2, '0')}`;

type Edit = (d: Device, r: Random, w: World) => Promise<void>;
const EDITS: Record<string, Edit> = {
  complete: (d, r, w) =>
    stepOn(d, w, 'complete', async (tx) =>
      completeTasks(tx, d.core.ctx, await d.core.schema(), {
        ids: [r.pick(w.series)!],
        subtasks: r.pick(['all', 'only-this'] as const),
      }),
    ),
  completeStep: (d, r, w) =>
    stepOn(d, w, 'completeStep', async (tx) =>
      completeTasks(tx, d.core.ctx, await d.core.schema(), { ids: [r.pick(w.steps)!] }),
    ),
  reopenStep: (d, r, w) => stepOn(d, w, 'reopenStep', (tx) => reopenTasks(tx, d.core.ctx, { ids: [r.pick(w.steps)!] })),
  skip: (d, r, w) => stepOn(d, w, 'skip', (tx) => skipOccurrence(tx, d.core.ctx, { ids: [r.pick(w.series)!] })),
  rename: (d, r, w) =>
    stepOn(d, w, 'rename', async (tx) =>
      updateTask(tx, d.core.ctx, await d.core.schema(), {
        id: r.pick(w.series)!,
        patch: { title: `Water plants ${r.below(100)}` },
      }),
    ),
  // the anchor moved by hand, sometimes back onto a date already completed: completing it again rewrites that copy
  anchor: (d, r, w) =>
    stepOn(d, w, 'anchor', async (tx) =>
      updateTask(tx, d.core.ctx, await d.core.schema(), { id: r.pick(w.series)!, patch: { do_date: day(r) } }),
    ),
  // the anchor's time (fixed in this device's zone) and the due group, set or cleared
  time: (d, r, w) => {
    const patch = r.pick([
      { do_time: randomTime(r) },
      { do_time: null },
      { due_date: day(r), due_time: randomTime(r) },
      { due_date: null },
    ])!;
    return stepOn(d, w, 'time', async (tx) =>
      updateTask(tx, d.core.ctx, await d.core.schema(), { id: r.pick(w.series)!, patch }),
    );
  },
  setRepeat: (d, r, w) =>
    stepOn(d, w, 'setRepeat', async (tx) =>
      setRepeat(tx, d.core.ctx, await d.core.schema(), { ids: [r.pick(w.series)!], phrase: r.pick(PHRASES)! }),
    ),
  removeRepeat: (d, r, w) =>
    stepOn(d, w, 'removeRepeat', (tx) => removeRepeat(tx, d.core.ctx, { ids: [r.pick(w.series)!] })),
  drop: (d, r, w) =>
    stepOn(d, w, 'drop', async (tx) =>
      moveToView(tx, d.core.ctx, await d.core.schema(), {
        ids: [r.pick(w.series)!],
        viewId: w.doneView,
        subtasks: r.pick(['all', 'only-this'] as const),
      }),
    ),
  deleteCopy: async (d, r, w) => {
    const id = r.pick(await liveCopies(d));
    if (id)
      await stepOn(d, w, 'deleteCopy', async (tx) => deleteTasks(tx, d.core.ctx, await d.core.schema(), { ids: [id] }));
  },
  restoreCopy: async (d, r, w) => {
    const id = await trashed(d, r);
    if (id) await stepOn(d, w, 'restoreCopy', (tx) => restoreTask(tx, d.core.ctx, { id }));
  },
  undo: undoLast,
};
/** How often each edit is chosen: completing most, so there are copies to delete, restore and undo. */
const WEIGHTS: [keyof typeof EDITS, number][] = [
  ['complete', 5],
  ['completeStep', 2],
  ['reopenStep', 1],
  ['skip', 1],
  ['rename', 1],
  ['anchor', 1],
  ['time', 2],
  ['setRepeat', 1],
  ['removeRepeat', 1],
  ['drop', 1],
  ['deleteCopy', 1],
  ['restoreCopy', 1],
  ['undo', 3],
];
const WEIGHED = WEIGHTS.flatMap(([edit, n]) => Array<keyof typeof EDITS>(n).fill(edit));

let sync: Replicas | undefined;
afterEach(() => sync?.close());
const totals = seedTotals();

describe('chaos: recurring tasks completed offline on three devices', () => {
  for (const seed of SEEDS) {
    it(
      `[DATA-59] [DATA-60] [SYNC-06] seed ${seed}: only the series repeat, and every live copy is one a step wrote, done, under its own id`,
      { timeout: scaledTimeout(LONG ? 300_000 : 60_000) },
      async () => {
        const s = (sync = await openReplicas());
        const r = generator(seed);
        const devices = devicesOf(s);
        const mac = devices[0]!.core;
        const w: World = { series: [], steps: [], doneView: '', copies: new Set() };
        for (let i = 0; i < SERIES; i++) {
          const id = await mac.task(
            { title: `Water plants ${i}`, do_date: FIXTURE_TODAY, tags: ['home'] },
            { asLeft: true },
          );
          await repeatStored(mac, id, 'FREQ=DAILY');
          w.series.push(id);
          w.steps.push(await mac.task({ title: `Check the soil ${i}`, parentId: id }));
        }
        const filter = parseFilter('done & #garden', (await mac.schema()).filter);
        if (!filter.ok) throw new Error(filter.error.message);
        w.doneView = await runOp(mac, createView, { pinned: true, name: 'Done in the garden', filter: filter.filter });
        await s.settled();
        const tally: Tally = {};
        await rounds(s, devices, r, ROUNDS, (d) => {
          const name = r.pick(WEIGHED)!;
          return tallied(tally, name, () => EDITS[name]!(d, r, w));
        });
        await checkConverged(s, devices);
        totals.add(tally);

        expect(w.copies.size, 'the run completed too few occurrences to test anything').toBeGreaterThan(SERIES);
        const rows = await storedRows(mac, 'task');
        const live = rows.filter((row) => lifecycleOf(row) === 'live');
        const liveIds = new Set(live.map((row) => row.id));
        expect(
          w.series.filter((id) => !liveIds.has(id)),
          'each series one live task',
        ).toEqual([]);
        const repeating = live.filter((row) => row.recurrence).map((row) => String(row.id));
        expect(
          repeating.filter((id) => !w.series.includes(id)),
          'only the series repeat: never a copy or a subtask',
        ).toEqual([]);
        const copies = live.filter((row) => row.repeat_of);
        expect(
          copies.map((row) => String(row.id)).filter((id) => !w.copies.has(id)),
          'every live copy is one a step wrote',
        ).toEqual([]);
        for (const row of copies) {
          expect(row.id, 'a copy’s id is its columns’').toBe(
            doneCopyId(
              mac.ctx,
              String(row.repeat_of),
              String(row.repeat_date),
              (row.copy_of as string | null) ?? undefined,
            ),
          );
          expect(row.status, 'a copy is done').toBe('done');
        }
        const keys = copies.map((row) => `${String(row.repeat_of)}|${String(row.repeat_date)}|${String(row.copy_of)}`);
        expect(keys.length - new Set(keys).size, 'no two live copies share their series, date and subtask').toBe(0);
      },
    );
  }

  totals.itRanEveryKind(WEIGHTS.map(([edit]) => edit));
});
