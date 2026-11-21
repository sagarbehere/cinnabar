import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { completeTasks } from '../../packages/core/src/operations/tasks';
import { UndoStack } from '../../packages/core/src/commands/undo';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { inTx } from '../../packages/core/src/tx';
import { repeatStored, runOp, storedRows, type TestCore } from '../../packages/core/src/testing';
import type { NewTask } from '../../packages/core/src/tasks';
import type { TwoReplicas } from './harness';

// [DATA-57] ADR 200 decision 28: what the two-replica tests of a recurring task share.

/** A daily series on the Mac with its do date today (FIXTURE_TODAY, 27 Sep 2026), tagged `home`, synced. */
export async function daily(sync: TwoReplicas, values: Partial<NewTask> = {}): Promise<string> {
  const id = await sync.mac.task(
    { title: 'Water plants', do_date: FIXTURE_TODAY, tags: ['home'], ...values },
    { asLeft: true },
  );
  await repeatStored(sync.mac, id, 'FREQ=DAILY');
  await sync.settled();
  return id;
}

export const complete = (t: TestCore, id: string) => runOp(t, completeTasks, { ids: [id] });
export const rowOn = async (t: TestCore, id: string) => (await storedRows(t, 'task', { id }))[0];

/** [DATA-57] The copies of series `id` on a replica, live ones by id, with their live tags. */
export async function copiesOn(t: TestCore, id: string) {
  const copies = (await storedRows(t, 'task')).filter((r) => r.repeat_of === id && lifecycleOf(r) === 'live');
  const tags = async (c: string) =>
    (await storedRows(t, 'task_tag', { task_id: c })).filter((r) => r.isDeleted !== 1).map((r) => r.tag);
  return Promise.all(copies.map(async (c) => ({ id: c.id, status: c.status, tags: await tags(String(c.id)) })));
}

/** Completes the series on `t` as a person would, on an undo stack, and returns the stack (its undo is the person's). */
export async function completedOnStack(t: TestCore, id: string): Promise<UndoStack> {
  const undo = new UndoStack();
  undo.push({
    label: 'Complete',
    set: await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids: [id] }))),
  });
  return undo;
}

/** Completes the series on `t` and undoes it, as a person would. */
export async function completedAndUndone(t: TestCore, id: string): Promise<void> {
  await (await completedOnStack(t, id)).undo(t.ctx);
}
