// R-321 [AGENT-04]: every task operation given a task that isn't live (in the Trash, or deleted forever) refuses it before
// writing anything, its tags, values and lists included. The operations are the exports of the task modules, so a new
// one is on the list or exempt with a reason.
import { describe, expect, it } from 'vitest';
import { asChanged } from '../changed';
import { builtinViewId } from '../ids';
import { addMockProperties, createTestCore, optionId, propertyIdOf, type TestCore } from '../testing';
import { inTx } from '../tx';
import { seedNewAccount } from '../views';
import * as listOps from './task-lists';
import * as taskOps from './tasks';
import { purgeTask } from './trash';

const ops = { ...taskOps, ...listOps };

/** Operations that take no existing task, with the reason. */
const EXEMPT: Record<string, string> = {
  createTask: 'makes a task; its parent is checked by `createTaskTx` ([TREE-01])',
};

/** How each operation is called on `id` (with `other`, a live task, where it needs a second). */
type Call = (t: TestCore, id: string, other: string) => Promise<unknown>;
const run = (
  t: TestCore,
  f: (
    s: Awaited<ReturnType<TestCore['schema']>>,
  ) => (tx: Parameters<Parameters<typeof inTx>[1]>[0]) => Promise<unknown>,
) => t.schema().then((s) => inTx(t.ctx, async (tx) => void (await f(s)(tx))));
const CALLS: Record<string, Call> = {
  completeTasks: (t, id) => run(t, (s) => (tx) => ops.completeTasks(tx, t.ctx, s, { ids: [id], subtasks: 'all' })),
  reopenTasks: (t, id) => run(t, () => (tx) => ops.reopenTasks(tx, t.ctx, { ids: [id] })),
  moveTasks: (t, id, other) => run(t, () => (tx) => ops.moveTasks(tx, t.ctx, { ids: [id], parent: other })),
  dropTasks: (t, id, other) =>
    run(t, () => (tx) => ops.dropTasks(tx, t.ctx, { ids: [id], target: other, placement: 'inside', view: undefined })),
  moveAmongSiblings: (t, id) =>
    run(t, () => (tx) => ops.moveAmongSiblings(tx, t.ctx, { id, direction: 1, view: { sort: [] } as never })),
  moveToView: (t, id) =>
    run(t, (s) => (tx) => ops.moveToView(tx, t.ctx, s, { ids: [id], viewId: builtinViewId(t.ctx, 'someday') })),
  deleteTasks: (t, id) => run(t, (s) => (tx) => ops.deleteTasks(tx, t.ctx, s, { ids: [id] })),
  changeTags: (t, id) => run(t, () => (tx) => ops.changeTags(tx, t.ctx, { ids: [id], add: ['work'] })),
  changeOption: async (t, id) => {
    const p = await propertyIdOf(t, 'context');
    const s = await t.schema();
    return run(
      t,
      () => (tx) => ops.changeOption(tx, t.ctx, s, { ids: [id], id: p, add: [optionId(s, 'context', 'Laptop')] }),
    );
  },
  setPropertyValue: async (t, id) => {
    const p = await propertyIdOf(t, 'waiting_on');
    return run(t, (s) => (tx) => ops.setPropertyValue(tx, t.ctx, s, { ids: [id], id: p, value: 'Ana' }));
  },
  updateTask: (t, id) =>
    run(t, (s) => (tx) => ops.updateTask(tx, t.ctx, s, { id, patch: { tags: { add: ['work'] } } })),
  updateTasks: (t, id, other) =>
    run(t, (s) => (tx) => ops.updateTasks(tx, t.ctx, s, { ids: [other, id], patch: { inbox: false } })), // B-96: the live one first
  editTaskInRow: (t, id) =>
    run(t, (s) => (tx) => ops.editTaskInRow(tx, t.ctx, s, { id, edit: asChanged({ title: 'Renamed' }) })),
  indentTasks: (t, id) => run(t, () => (tx) => ops.indentTasks(tx, t.ctx, { ids: [id] })),
  outdentTasks: (t, id) => run(t, () => (tx) => ops.outdentTasks(tx, t.ctx, { ids: [id] })),
};

describe('[AGENT-04] R-321: an operation given a task that isn’t live refuses it before writing anything', () => {
  it('[AGENT-04] every exported task operation is called below, or exempt with a reason', () => {
    const exported = Object.entries(ops)
      .filter(([, v]) => typeof v === 'function')
      .map(([k]) => k)
      .filter((k) => /^[a-z]/.test(k));
    const operations = exported.filter((k) => ops[k as keyof typeof ops].length >= 3); // (tx, ctx, …): not a helper
    expect(operations.filter((k) => !(k in CALLS) && !(k in EXEMPT))).toEqual([]);
    expect(Object.keys(CALLS).filter((k) => !operations.includes(k))).toEqual([]);
  });

  for (const [name, call] of Object.entries(CALLS)) {
    it(`[AGENT-04] ${name}: a task in the Trash, and one deleted forever, are refused`, async () => {
      const t = createTestCore();
      await seedNewAccount(t.ctx);
      await addMockProperties(t);
      const live = await t.task({ title: 'Live' });
      const [trashed, purged] = [await t.task({ title: 'Trashed' }), await t.task({ title: 'Purged' })];
      await inTx(t.ctx, async (tx) => void (await ops.deleteTasks(tx, t.ctx, await t.schema(), { ids: [trashed] })));
      await inTx(t.ctx, async (tx) => void (await ops.deleteTasks(tx, t.ctx, await t.schema(), { ids: [purged] })));
      await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: purged }));
      for (const gone of [trashed, purged])
        await expect(call(t, gone, live), gone === trashed ? 'in the Trash' : 'deleted forever').rejects.toThrow(
          'That task doesn’t exist.',
        );
    });
  }
});
