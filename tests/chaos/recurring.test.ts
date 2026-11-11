import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { CoreError } from '../../packages/core/src/context';
import { doneCopyId } from '../../packages/core/src/ids';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { completeTasks, reopenTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { skipOccurrence } from '../../packages/core/src/operations/repeats';
import { inTx, type ChangeSet, type Tx } from '../../packages/core/src/tx';
import { readTask, repeatStored, storedRows } from '../../packages/core/src/testing';
import { replicas, type Replicas } from '../sync/harness';
import { checkConverged, DEVICES, devicesOf, generator, LONG, rounds, SEEDS, type Device, type Random } from './kit';

// [DATA-59] The chaos test with recurring tasks (ADR 156, ADR 200 decision 28): three devices go offline and online at
// random while they complete, skip and edit a few daily series and their subtasks. All online and repaired, they must
// agree as every chaos test does, and each series must be one live, open task with its repeat, and its live copies
// exactly the copies some device's step wrote: one per occurrence completed (and one per subtask copied with it), each
// done, its id the one its columns make. Nothing here deletes or undoes, so every copy written stays.

const ROUNDS = LONG ? 80 : 20;
const SERIES = 3;

/** Writes `write` as one step on `d` and adds the ids of the done copies it wrote to `copies`; a refusal is an answer. */
async function stepCopying(d: Device, copies: Set<string>, write: (tx: Tx) => Promise<unknown>): Promise<void> {
  let set: ChangeSet;
  try {
    set = await inTx(d.core.ctx, async (tx) => void (await write(tx)));
  } catch (e) {
    if (e instanceof CoreError) return; // a skip of a series that has ended, a row changed meanwhile
    throw e;
  }
  for (const r of set.rows) if (r.table === 'task' && (r.after.repeat_of ?? r.original.repeat_of)) copies.add(r.id);
}

type Edit = (d: Device, r: Random, s: { series: string[]; steps: string[]; copies: Set<string> }) => Promise<void>;
const EDITS: [Edit, number][] = [
  [async (d, r, s) => stepCopying(d, s.copies, async (tx) => completeTasks(tx, d.core.ctx, await d.core.schema(), { ids: [r.pick(s.series)!], subtasks: r.pick(['all', 'only-this'] as const) })), 5],
  [async (d, r, s) => stepCopying(d, s.copies, async (tx) => completeTasks(tx, d.core.ctx, await d.core.schema(), { ids: [r.pick(s.steps)!] })), 2],
  [async (d, r, s) => stepCopying(d, s.copies, (tx) => reopenTasks(tx, d.core.ctx, { ids: [r.pick(s.steps)!] })), 1],
  [async (d, r, s) => stepCopying(d, s.copies, (tx) => skipOccurrence(tx, d.core.ctx, { ids: [r.pick(s.series)!] })), 1],
  [async (d, r, s) => stepCopying(d, s.copies, async (tx) => updateTask(tx, d.core.ctx, await d.core.schema(), { id: r.pick(s.series)!, patch: { title: `Water plants ${r.below(100)}` } })), 1],
  // the anchor moved by hand, sometimes back onto a date already completed: completing it again rewrites that copy
  [async (d, r, s) => stepCopying(d, s.copies, async (tx) => updateTask(tx, d.core.ctx, await d.core.schema(), { id: r.pick(s.series)!, patch: { do_date: `2026-09-${String(24 + r.below(7)).padStart(2, '0')}` } })), 1],
];
const WEIGHED = EDITS.flatMap(([edit, n]) => Array<Edit>(n).fill(edit));

let sync: Replicas | undefined;
afterEach(() => sync?.close());

describe('chaos: recurring tasks completed offline on three devices', () => {
  for (const seed of SEEDS) {
    it(`[DATA-59] [SYNC-06] seed ${seed}: each series one live task, and one copy per occurrence completed`, { timeout: LONG ? 300_000 : 60_000 }, async () => {
      const s = (sync = await replicas(DEVICES));
      const r = generator(seed);
      const devices = devicesOf(s);
      const mac = devices[0]!.core;
      const series: string[] = [];
      const steps: string[] = [];
      for (let i = 0; i < SERIES; i++) {
        const id = await mac.task({ title: `Water plants ${i}`, do_date: FIXTURE_TODAY, tags: ['home'] }, { asLeft: true });
        await repeatStored(mac, id, 'FREQ=DAILY');
        series.push(id);
        steps.push(await mac.task({ title: `Check the soil ${i}`, parentId: id }));
      }
      await s.settled();
      const copies = new Set<string>();
      await rounds(s, devices, r, ROUNDS, (d) => r.pick(WEIGHED)!(d, r, { series, steps, copies }));
      await checkConverged(s, devices);

      expect(copies.size, 'the run completed too few occurrences to test anything').toBeGreaterThan(SERIES);
      const rows = await storedRows(mac, 'task');
      const repeating = rows.filter((row) => row.recurrence && lifecycleOf(row) === 'live').map((row) => row.id).sort();
      expect(repeating, 'each series one live task, and no other repeats').toEqual([...series].sort());
      for (const id of series) {
        const task = await readTask(mac, id);
        expect(task.status, 'the series stays one open task').toBe('open');
        expect(JSON.parse(String(task.recurrence)), 'with its repeat').toMatchObject({ rule: 'FREQ=DAILY' });
      }
      const live = rows.filter((row) => row.repeat_of && lifecycleOf(row) === 'live');
      expect(live.map((row) => row.id).sort(), 'the live copies are those written').toEqual([...copies].sort());
      for (const row of live) {
        expect(row.id, 'a copy’s id is its columns’').toBe(doneCopyId(mac.ctx, String(row.repeat_of), String(row.repeat_date), (row.copy_of as string | null) ?? undefined));
        expect(row.status).toBe('done');
      }
    });
  }
});
