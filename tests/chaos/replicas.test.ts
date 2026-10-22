import { afterEach, describe, expect, it } from 'vitest';
import { UndoStack } from '../../packages/core/src/commands/undo';
import { CoreError } from '../../packages/core/src/context';
import { findCycles } from '../../packages/core/src/cycles';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { completeTasks, createTask, deleteTasks, changeTags, moveTasks, reopenTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { purgeTask, restoreTask } from '../../packages/core/src/operations/trash';
import { SYNCED_TABLES } from '../../packages/core/src/tables';
import { listTrash } from '../../packages/core/src/tasks';
import { undoable } from '../../packages/core/src/commands/undoable';
import type { Tx } from '../../packages/core/src/tx';
import { addMockProperties, commandContext, liveTasks, storedRows, type TestCore } from '../../packages/core/src/testing';
import { replicas, type Replicas } from '../sync/harness';

// The chaos test (ADR 156): three devices of one account go offline and online at random and make
// random edits through core's operations, as the app's commands do; then, all online and repaired,
// they must hold the same rows, one acyclic tree, no live task under a deleted parent, and a second
// repair must write nothing (§4 rule 4). The seed makes the edits repeatable (the timing of
// messages isn't). Short in the full run (`npm run test:evolu`); `npm run test:chaos` runs it long.

const LONG = !!process.env.CHAOS_LONG;
/** Fixed seeds, so a failure repeats; the long run adds one new seed per run, printed in its name. */
const SEEDS = LONG ? [...Array.from({ length: 12 }, (_, i) => i + 1), Date.now() % 1_000_000] : [1, 2];
const ROUNDS = LONG ? 120 : 30;
const DEVICES = ['mac-studio', 'firefox', 'webkit'] as const;
/** The chance in a round that a device goes offline, or comes back online. */
const TOGGLE = 0.15;
/** At most this long between rounds, so some messages arrive mid-way and some wait (ms). */
const MAX_PAUSE_MS = 15;
/** How long the replicas may take to converge once every device is online. */
const SETTLE_MS = 30_000;

/** mulberry32: a small seeded generator, so a seed repeats the same choices. */
function generator(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { next, below, pick: <T>(items: readonly T[]): T | undefined => items[below(items.length)] };
}
type Random = ReturnType<typeof generator>;

interface Device {
  name: string;
  core: TestCore;
  undo: UndoStack;
  online: boolean;
}

/** One random edit, as a command makes it: through an operation inside a transaction, kept for undo. */
type Edit = (d: Device, r: Random) => Promise<void>;

/** As `undoable` runs a command's transaction (R-197): the same function, its notification unheard. */
const step = (d: Device, label: string, write: (tx: Tx) => Promise<unknown>): Promise<void> =>
  undoable({ ...commandContext(d.core, { undo: d.undo }).ctx, notify: () => undefined }, label, async (tx) => void (await write(tx)));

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

/** Every stored row of every synced table (the catalogue's, R-198), as one text: what a write would change. */
async function rowsText(t: TestCore): Promise<string> {
  return JSON.stringify(await Promise.all(SYNCED_TABLES.map((table) => storedRows(t, table))));
}

/** `settled()` already holds every device to the same rows in every table; this adds what one device's rows must be. */
async function checkConverged(sync: Replicas, devices: Device[]): Promise<void> {
  await sync.settled(SETTLE_MS);
  await sync.maintainAll(); // each repairs on its own (cycles, orphans, lifecycle mixes), then they sync
  const repaired = await Promise.all(devices.map((d) => rowsText(d.core)));
  await sync.maintainAll();
  for (const [i, d] of devices.entries()) expect(await rowsText(d.core), `a second repair wrote something on ${d.name} (§4 rule 4)`).toBe(repaired[i]);
  // ADR 169: every task not deleted for good, live or in the Trash; one deleted for good is read by nothing
  const tasks = (await storedRows(devices[0]!.core, 'task')).filter((t) => lifecycleOf(t) !== 'gone');
  expect(findCycles(new Map(tasks.map((t) => [t.id as string, t.parent_id as string | null])))).toEqual([]);
  const live = await liveTasks(devices[0]!.core);
  const liveIds = new Set(live.map((t) => t.id));
  const underDeleted = live.filter((t) => typeof t.parent_id === 'string' && !liveIds.has(t.parent_id));
  expect(underDeleted, 'a live task under a deleted parent ([TREE-18])').toEqual([]);
  for (const d of devices.slice(1)) expect(await liveTasks(d.core), `${d.name} reads differently`).toEqual(live);
}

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
      const devices: Device[] = DEVICES.map((name) => ({ name, core: s.devices[name]!, undo: new UndoStack(), online: true }));
      await addMockProperties(devices[0]!.core);
      await s.settled();
      const tally: Tally = {};
      for (let round = 0; round < ROUNDS; round++) {
        for (const d of devices) {
          if (r.next() < TOGGLE) {
            (d.online ? s.offline : s.online)(d.name);
            d.online = !d.online;
          }
          await randomEdit(d, r, tally);
        }
        await new Promise((resolve) => setTimeout(resolve, r.below(MAX_PAUSE_MS)));
      }
      for (const d of devices.filter((x) => !x.online)) s.online(d.name);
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
