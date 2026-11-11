import { afterEach, describe, expect, it } from 'vitest';
import { CoreError } from '../../packages/core/src/context';
import { completeTasks, createTask, deleteTasks, changeTags, moveTasks, reopenTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { purgeTask, restoreTask } from '../../packages/core/src/operations/trash';
import { listTrash } from '../../packages/core/src/tasks';
import { addMockProperties, liveTasks } from '../../packages/core/src/testing';
import { replicas, type Replicas } from '../sync/harness';
import { checkConverged, DEVICES, devicesOf, generator, LONG, rounds, SEEDS, step, type Device, type Random } from './kit';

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
    await step(d, 'create', (tx) => createTask(tx, d.core.ctx, schema, { title: `Task ${r.below(1000)}`, ...(parentId ? { parentId } : {}) }));
  },
  rename: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    if (id) await step(d, 'rename', (tx) => updateTask(tx, d.core.ctx, schema, { id, patch: { title: `Renamed ${r.below(1000)}` } }));
  },
  move: async (d, r) => {
    const id = await one(d, r);
    const parent = r.next() < 0.3 ? null : ((await one(d, r)) ?? null);
    if (id) await step(d, 'move', (tx) => moveTasks(tx, d.core.ctx, { ids: [id], parent }));
  },
  complete: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    if (id) await step(d, 'complete', (tx) => completeTasks(tx, d.core.ctx, schema, { ids: [id], subtasks: r.pick(['all', 'only-this'] as const) }));
  },
  reopen: async (d, r) => {
    const id = await one(d, r);
    if (id) await step(d, 'reopen', (tx) => reopenTasks(tx, d.core.ctx, { ids: [id] }));
  },
  date: async (d, r) => {
    const id = await one(d, r);
    const schema = await d.core.schema();
    const doDate = r.next() < 0.3 ? null : `2026-11-${String(1 + r.below(28)).padStart(2, '0')}`;
    if (id) await step(d, 'date', (tx) => updateTask(tx, d.core.ctx, schema, { id, patch: { do_date: doDate } }));
  },
  tag: async (d, r) => {
    const id = await one(d, r);
    const tag = r.pick(['home', 'work', 'errand'])!;
    if (id) await step(d, 'tag', (tx) => changeTags(tx, d.core.ctx, { ids: [id], ...(r.next() < 0.6 ? { add: [tag] } : { remove: [tag] }) }));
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
    const item = r.pick(await listTrash(d.core.ctx));
    if (item) await step(d, 'restore', (tx) => restoreTask(tx, d.core.ctx, { id: item.id }));
  },
  purge: async (d, r) => {
    const item = r.pick(await listTrash(d.core.ctx));
    if (item) await step(d, 'purge', (tx) => purgeTask(tx, d.core.ctx, { id: item.id }));
  },
  undo: async (d) => void (d.undo.canUndo ? await d.undo.undo(d.core.ctx) : undefined),
};
/** How often each edit is chosen: creating and editing more than deleting, so the tree grows. */
const WEIGHTS: [keyof typeof EDITS, number][] = [
  ['create', 6], ['rename', 3], ['move', 5], ['complete', 2], ['reopen', 1], ['date', 2], ['tag', 2],
  ['value', 2], ['delete', 2], ['restore', 1], ['purge', 1], ['undo', 2],
];
const WEIGHED = WEIGHTS.flatMap(([edit, n]) => Array<keyof typeof EDITS>(n).fill(edit));

/** Runs one random edit; a refusal (`CoreError`: a move into its own branch, a row gone meanwhile) is an answer, counted. */
async function randomEdit(d: Device, r: Random, tally: Tally): Promise<void> {
  const name = r.pick(WEIGHED)!;
  const kind = (tally[name] ??= { ran: 0, refused: 0 });
  kind.ran++;
  try {
    await EDITS[name]!(d, r);
  } catch (e) {
    if (!(e instanceof CoreError)) throw e;
    kind.refused++;
  }
}
/** How often each kind of edit ran, and how often it was refused. */
type Tally = Record<string, { ran: number; refused: number }>;
/** R-198: a kind run this often that never once succeeded refuses what it should take (undo aside: it may have nothing to undo). */
const MIN_RUNS = 3;
const neverSucceeded = (tally: Tally) => Object.entries(tally).filter(([name, k]) => name !== 'undo' && k.ran >= MIN_RUNS && k.refused === k.ran).map(([name, k]) => `${name} (${k.ran}×)`);

let sync: Replicas | undefined;
afterEach(() => sync?.close());
/** Every seed's tally summed: a rare kind (weight 1) can run under `MIN_RUNS` times in one seed (review F1 of 8ff3b40). */
const total: Tally = {};
/** How many seeds' runs reached their end: the sum means something only when all did (not under `-t`, nor after a failure). */
let seedsDone = 0;
const addTally = (into: Tally, from: Tally) => {
  for (const [name, k] of Object.entries(from)) {
    const sum = (into[name] ??= { ran: 0, refused: 0 });
    sum.ran += k.ran;
    sum.refused += k.refused;
  }
};

describe('chaos: three devices, random offline periods and concurrent edits', () => {
  for (const seed of SEEDS) {
    it(`[SYNC-06] [TREE-10] [TREE-18] seed ${seed}: all converge to one sound tree`, { timeout: LONG ? 300_000 : 60_000 }, async () => {
      const s = (sync = await replicas(DEVICES));
      const r = generator(seed);
      const devices = devicesOf(s);
      await addMockProperties(devices[0]!.core);
      await s.settled();
      const tally: Tally = {};
      await rounds(s, devices, r, ROUNDS, (d) => randomEdit(d, r, tally));
      await checkConverged(s, devices);
      addTally(total, tally);
      seedsDone++;
      expect(neverSucceeded(tally), 'kinds of edit refused every time they ran').toEqual([]);
      expect((await liveTasks(devices[0]!.core)).length, 'the run made too few tasks to test anything').toBeGreaterThan(5);
    });
  }

  it('over every seed, each kind of edit ran, and none was refused every time it ran', (ctx) => {
    if (seedsDone !== SEEDS.length) ctx.skip(`only ${seedsDone} of ${SEEDS.length} seeds ran to their end`);
    expect(WEIGHTS.map(([edit]) => edit).filter((edit) => !total[edit]), 'kinds of edit that never ran').toEqual([]);
    expect(neverSucceeded(total), 'kinds of edit refused every time they ran, over every seed').toEqual([]);
  });
});
