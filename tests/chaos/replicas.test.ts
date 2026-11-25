import { afterEach, describe, expect, it } from 'vitest';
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
import {
  completeTasks,
  createTask,
  deleteTasks,
  moveTasks,
  reopenTasks,
  updateTask,
} from '../../packages/core/src/operations/tasks';
import { changeTags } from '../../packages/core/src/operations/task-lists';
import { purgeTask, restoreTask } from '../../packages/core/src/operations/trash';
import { addMockProperties, liveTasks } from '../../packages/core/src/testing';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// The chaos test (ADR 156): three devices of one account go offline and online at random and make
// random edits through core's operations, as the app's commands do; then, all online and repaired,
// they must hold the same rows, one acyclic tree, no live task under a deleted parent, and a second
// repair must write nothing (§4 rule 4). The seed makes the edits repeatable (the timing of
// messages isn't). Short in the full run (`npm run test:evolu`); `npm run test:chaos` runs it long.

const ROUNDS = LONG ? 120 : 30;

/** One random edit, as a command makes it: through an operation inside a transaction, kept for undo. */
type Edit = (d: Device, r: Random) => Promise<void>;

const ids = async (d: Device) => (await liveTasks(d.core)).map((t) => t.id);
const one = async (d: Device, r: Random) => r.pick(await ids(d));

const EDITS: Record<string, Edit> = {
  create: async (d, r) => {
    const schema = await d.core.schema();
    const parentId = r.next() < 0.5 ? await one(d, r) : undefined;
    await step(d, 'create', (tx) =>
      createTask(tx, d.core.ctx, schema, { title: `Task ${r.below(1000)}`, ...(parentId ? { parentId } : {}) }),
    );
  },
  rename: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    if (id)
      await step(d, 'rename', (tx) =>
        updateTask(tx, d.core.ctx, schema, { id, patch: { title: `Renamed ${r.below(1000)}` } }),
      );
  },
  move: async (d, r) => {
    const id = await one(d, r);
    const parent = r.next() < 0.3 ? null : ((await one(d, r)) ?? null);
    if (id) await step(d, 'move', (tx) => moveTasks(tx, d.core.ctx, { ids: [id], parent }));
  },
  complete: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    if (id)
      await step(d, 'complete', (tx) =>
        completeTasks(tx, d.core.ctx, schema, { ids: [id], subtasks: r.pick(['all', 'only-this'] as const) }),
      );
  },
  reopen: async (d, r) => {
    const id = await one(d, r);
    if (id) await step(d, 'reopen', (tx) => reopenTasks(tx, d.core.ctx, { ids: [id] }));
  },
  date: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    const day = `2026-11-${String(1 + r.below(28)).padStart(2, '0')}`;
    // R-449: times too, so their instants (`repairInstants`) and their zones (each device in its own) are raced: a date alone, a time alone, both, or cleared
    const patch = r.pick([
      { do_date: day },
      { do_time: randomTime(r) },
      { due_date: day, due_time: randomTime(r) },
      { do_date: null },
      { due_time: null },
    ])!;
    if (id) await step(d, 'date', (tx) => updateTask(tx, d.core.ctx, schema, { id, patch }));
  },
  tag: async (d, r) => {
    const id = await one(d, r);
    const tag = r.pick(['home', 'work', 'errand'])!;
    if (id)
      await step(d, 'tag', (tx) =>
        changeTags(tx, d.core.ctx, { ids: [id], ...(r.next() < 0.6 ? { add: [tag] } : { remove: [tag] }) }),
      );
  },
  value: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    const estimate = r.next() < 0.2 ? null : 5 * (1 + r.below(24));
    if (id) await step(d, 'value', (tx) => updateTask(tx, d.core.ctx, schema, { id, patch: { props: { estimate } } }));
  },
  delete: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    if (id) await step(d, 'delete', (tx) => deleteTasks(tx, d.core.ctx, schema, { ids: [id] }));
  },
  restore: async (d, r) => {
    const id = await trashed(d, r);
    if (id) await step(d, 'restore', (tx) => restoreTask(tx, d.core.ctx, { id }));
  },
  purge: async (d, r) => {
    const id = await trashed(d, r);
    if (id) await step(d, 'purge', (tx) => purgeTask(tx, d.core.ctx, { id }));
  },
  undo: undoLast,
};
/** How often each edit is chosen: creating and editing more than deleting, so the tree grows. */
const WEIGHTS: [keyof typeof EDITS, number][] = [
  ['create', 6],
  ['rename', 3],
  ['move', 5],
  ['complete', 2],
  ['reopen', 1],
  ['date', 2],
  ['tag', 2],
  ['value', 2],
  ['delete', 2],
  ['restore', 1],
  ['purge', 1],
  ['undo', 2],
];
const WEIGHED = WEIGHTS.flatMap(([edit, n]) => Array<keyof typeof EDITS>(n).fill(edit));

/** Runs one random edit, counted in `tally`. */
const randomEdit = (d: Device, r: Random, tally: Tally): Promise<void> => {
  const name = r.pick(WEIGHED)!;
  return tallied(tally, name, () => EDITS[name]!(d, r));
};

let sync: Replicas | undefined;
afterEach(() => sync?.close());
const totals = seedTotals();

describe('chaos: three devices, random offline periods and concurrent edits', () => {
  for (const seed of SEEDS) {
    it(
      `[SYNC-06] [TREE-10] [TREE-18] seed ${seed}: all converge to one sound tree`,
      { timeout: scaledTimeout(LONG ? 300_000 : 60_000) },
      async () => {
        const s = (sync = await openReplicas());
        const r = generator(seed);
        const devices = devicesOf(s);
        await addMockProperties(devices[0]!.core);
        await s.settled();
        const tally: Tally = {};
        await rounds(s, devices, r, ROUNDS, (d) => randomEdit(d, r, tally));
        await checkConverged(s, devices);
        totals.add(tally);
        expect(
          (await liveTasks(devices[0]!.core)).length,
          'the run made too few tasks to test anything',
        ).toBeGreaterThan(5);
      },
    );
  }

  totals.itRanEveryKind(WEIGHTS.map(([edit]) => edit));
});
