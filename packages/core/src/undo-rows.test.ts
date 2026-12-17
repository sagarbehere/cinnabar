import { describe, expect, it } from 'vitest';
import { oneLineName } from './one-line';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { UndoStack } from './commands/undo';
import { taskTagId } from './ids';
import { completeTaskTx } from './tasks';
import { createTestCore, doneCopyStored, readTask, storedRows, writtenElsewhere, updateTaskTx } from './testing';
import { Tx, inTx } from './tx';
import { keptSummary, reapply, revert } from './undo-rows';

// Undo and redo, row by row ([CMD-15], [CMD-17], [CMD-46], ADR 080).

/** A task inserted and committed in a step of its own: the step to undo and redo. */
async function created() {
  const t = createTestCore();
  const tx = new Tx(t.ctx);
  const id = tx.insert('task', {
    title: oneLineName('Buy milk'),
    status: 'open',
    order_key: 'a0',
    created_at: t.ctx.clock.now(),
  });
  return { t, id, set: await tx.commit([]) };
}

describe('revert and reapply (ADR 080)', () => {
  it('[CMD-15] undoing a creation writes the whole lifecycle set at the time of the undo, so the task is gone for good', async () => {
    const { t, id, set } = await created();
    const undoneAt = t.ctx.clock.now(); // the test clock moves on every call: the undo's own time comes next
    await revert(t.ctx, set);
    const [row] = await storedRows(t, 'task', { id });
    expect(row).toMatchObject({ isDeleted: 1, deleted_at: expect.any(String), purged_at: row?.deleted_at });
    expect(String(row?.purged_at) > undoneAt).toBe(true); // stamped when undone, not when created
  });

  it('[CMD-17] redoing a creation clears the whole set, so the task is live again and nothing of the undo is left', async () => {
    const { t, id, set } = await created();
    const out = await revert(t.ctx, set);
    await reapply(t.ctx, out.undone);
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({
      title: 'Buy milk',
      isDeleted: 0,
      deleted_at: null,
      purged_at: null,
    });
  });

  it('[CMD-17] redo keeps the lifecycle a created row was written with (an import of a task in the Trash)', async () => {
    const t = createTestCore();
    const id = t.storage.idFromString('tx trashed');
    const tx = new Tx(t.ctx);
    tx.upsertKnown(
      'task',
      id,
      {
        title: 'Old',
        status: 'open',
        order_key: 'a0',
        isDeleted: 1,
        deleted_at: '2026-09-01T10:00:00.000Z',
        purged_at: null,
      },
      undefined,
    );
    const set = await tx.commit([]);
    const out = await revert(t.ctx, set);
    await reapply(t.ctx, out.undone);
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({
      isDeleted: 1,
      deleted_at: '2026-09-01T10:00:00.000Z',
      purged_at: null,
    });
  });

  it('[CMD-15] a created row of a table without a Trash is only marked deleted', async () => {
    const t = createTestCore();
    const tx = new Tx(t.ctx);
    const id = tx.insert('sidebar_group', { name: oneLineName('Work'), order_key: 'a0' });
    const set = await tx.commit([]);
    const out = await revert(t.ctx, set);
    expect((await storedRows(t, 'sidebar_group', { id }))[0]).toMatchObject({ isDeleted: 1 });
    await reapply(t.ctx, out.undone);
    expect((await storedRows(t, 'sidebar_group', { id }))[0]).toMatchObject({ name: 'Work', isDeleted: 0 });
  });
});

describe('undo keeps what changed since (ADR 080 unit b)', () => {
  it('[CMD-15] a row changed since is kept and the others are put back; the kept one is named', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    const set = await inTx(t.ctx, async (tx) => {
      await updateTaskTx(tx, t.ctx, a, { due_date: '2026-10-02' });
      await updateTaskTx(tx, t.ctx, b, { due_date: '2026-10-02' });
    });
    await writtenElsewhere(t, 'task', b, { due_date: '2026-10-05' });
    const out = await revert(t.ctx, set);
    expect([(await readTask(t, a)).due_date, (await readTask(t, b)).due_date]).toEqual([null, '2026-10-05']);
    expect(out.applied.rows.map((r) => r.id)).toEqual([a]);
    expect(keptSummary(out.kept)).toEqual({ tasks: 1, other: false });
  });

  it('[CMD-15] another column of a group the step wrote counts as a change; a column outside it doesn’t', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const p = await t.task({ title: 'P' });
    const done = await inTx(t.ctx, (tx) => completeTaskTx(tx, t.ctx, a));
    await writtenElsewhere(t, 'task', a, { completed_at: '2026-09-27T10:00:00.000Z', notes: 'noted elsewhere' }); // completion is one group; notes isn't in it
    expect((await revert(t.ctx, done)).kept).toHaveLength(1);
    const titled = await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, p, { title: 'Plan' }));
    await writtenElsewhere(t, 'task', p, { notes: 'noted elsewhere' });
    expect((await revert(t.ctx, titled)).kept).toHaveLength(0);
    expect((await readTask(t, p)).title).toBe('P');
  });

  it('[CMD-15] the same value written elsewhere counts as unchanged', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const set = await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, a, { due_date: '2026-10-02' }));
    await writtenElsewhere(t, 'task', a, { due_date: '2026-10-02' });
    expect((await revert(t.ctx, set)).kept).toEqual([]);
  });

  it('[CMD-15] a created task is kept when it changed since or has a subtask left under it; one made with it goes with it', async () => {
    const t = createTestCore();
    // One step that makes a task and its subtask: an import does (ADR 063), with the rows it read.
    const made = new Tx(t.ctx);
    const [parent, child] = [t.storage.idFromString('undo trip'), t.storage.idFromString('undo flights')];
    made.upsertKnown(
      'task',
      parent,
      { title: 'Trip', status: 'open', parent_id: null, order_key: 'a0', isDeleted: 0 },
      undefined,
    );
    made.upsertKnown(
      'task',
      child,
      { title: 'Flights', status: 'open', parent_id: parent, order_key: 'a0', isDeleted: 0 },
      undefined,
    );
    const set = await made.commit([]);
    const later = await t.task({ title: 'Visa', parentId: parent }); // made since, by anyone
    expect((await revert(t.ctx, set)).kept.map((r) => r.id)).toEqual([parent]);
    expect([(await readTask(t, parent)).title, (await storedRows(t, 'task', { id: child }))[0]?.purged_at]).toEqual([
      'Trip',
      expect.any(String),
    ]);
    expect((await readTask(t, later)).parent_id).toBe(parent);
  });

  it('[CMD-15] a created task tagged since is kept, with the tag: an undo never takes back what was added to it since', async () => {
    const t = createTestCore();
    const made = new Tx(t.ctx);
    const id = t.storage.idFromString('undo call');
    made.upsertKnown(
      'task',
      id,
      { title: 'Call', status: 'open', parent_id: null, order_key: 'a0', isDeleted: 0 },
      undefined,
    );
    const set = await made.commit([]);
    await writtenElsewhere(t, 'task_tag', taskTagId(t.ctx, id, 'calls'), { task_id: id, tag: 'calls' }); // tagged since
    expect((await revert(t.ctx, set)).kept.map((r) => r.id)).toEqual([id]);
    expect((await readTask(t, id)).tags).toEqual(['calls']);
  });

  it('[CMD-15] the rows made with a created task stay with it when it is kept', async () => {
    const t = createTestCore();
    const made = new Tx(t.ctx);
    const id = t.storage.idFromString('undo pay');
    const tag = taskTagId(t.ctx, id, 'bills');
    made.upsertKnown(
      'task',
      id,
      { title: 'Pay', status: 'open', parent_id: null, order_key: 'a0', isDeleted: 0 },
      undefined,
    );
    made.upsertKnown('task_tag', tag, { task_id: id, tag: 'bills', isDeleted: 0 }, undefined);
    const set = await made.commit([]);
    await writtenElsewhere(t, 'task', id, { title: 'Pay rent' }); // the task changed since
    expect((await revert(t.ctx, set)).kept.map((r) => r.id).sort()).toEqual([id, tag].sort());
    expect((await readTask(t, id)).tags).toEqual(['bills']);
  });

  it('[DATA-60] [CMD-15] a step that made a series with its history (an import) moved nothing forward: its rows are judged one by one', async () => {
    const t = createTestCore();
    const made = new Tx(t.ctx);
    const [series, copy] = [t.storage.idFromString('undo series'), t.storage.idFromString('undo copy')];
    made.upsertKnown(
      'task',
      series,
      { title: 'Water', status: 'open', parent_id: null, order_key: 'a0', isDeleted: 0, repeat_done: 3 },
      undefined,
    );
    made.upsertKnown(
      'task',
      copy,
      { title: 'Water', status: 'done', parent_id: null, order_key: 'a1', isDeleted: 0, repeat_of: series },
      undefined,
    );
    const set = await made.commit([]);
    await writtenElsewhere(t, 'task', copy, { title: 'Watered' }); // one of its history changed since
    expect((await revert(t.ctx, set)).kept.map((r) => r.id)).toEqual([copy]);
  });

  it('[DATA-60] [CMD-15] a step that writes a series’ rule with its count (a repeat set, an import over it) moved nothing forward: a copy it rewrote is judged alone', async () => {
    const t = createTestCore();
    const series = t.storage.idFromString('undo rule series');
    await writtenElsewhere(t, 'task', series, {
      title: 'Water',
      status: 'open',
      parent_id: null,
      order_key: 'a0',
      repeat_done: 1,
    });
    const copy = await doneCopyStored(t, series, FIXTURE_TODAY);
    const set = await inTx(t.ctx, async (tx) => {
      await tx.update('task', series, { recurrence: '{"rule":"FREQ=WEEKLY"}', repeat_done: 0 });
      await tx.update('task', copy, { title: oneLineName('Watered') });
    });
    await writtenElsewhere(t, 'task', copy, { title: 'Watered, twice' }); // the copy changed since
    expect((await revert(t.ctx, set)).kept.map((r) => r.id)).toEqual([copy]);
    expect((await readTask(t, series)).repeat_done).toBe(1); // the rule's step put back
  });

  it('[DATA-09] every task row put back is signed by the device that undoes, and redo too', async () => {
    const t = createTestCore({ device: 'iphone' });
    const a = await t.task({ title: 'A' });
    await writtenElsewhere(t, 'task', a, { notes: 'from the Mac' }, { device: 'mac-studio' }); // last signed by another device
    const set = await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, a, { title: 'B' }));
    const out = await revert(t.ctx, set);
    expect((await storedRows(t, 'task', { id: a }))[0]?.updated_by).toBe('iphone'); // not the mac-studio it held before
    await reapply(t.ctx, out.undone);
    expect((await storedRows(t, 'task', { id: a }))[0]).toMatchObject({ title: 'B', updated_by: 'iphone' });
  });

  it('[CMD-17] redo re-applies only what the undo put back, and only while it still holds what the undo left', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    const set = await inTx(t.ctx, async (tx) => {
      await updateTaskTx(tx, t.ctx, a, { title: 'A2' });
      await updateTaskTx(tx, t.ctx, b, { title: 'B2' });
    });
    await writtenElsewhere(t, 'task', b, { title: 'B from the phone' });
    const undone = await revert(t.ctx, set);
    expect(undone.applied.rows.map((r) => r.id)).toEqual([a]);
    await writtenElsewhere(t, 'task', a, { title: 'A from the phone' });
    const redone = await reapply(t.ctx, undone.undone);
    expect(redone.kept.map((r) => r.id)).toEqual([a]);
    expect([(await readTask(t, a)).title, (await readTask(t, b)).title]).toEqual([
      'A from the phone',
      'B from the phone',
    ]);
  });

  it('[CMD-46] a step that put back nothing leaves the stack: there is nothing to redo, and the next undo takes the step before', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const stack = new UndoStack();
    stack.push({ label: 'Rename', set: await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, a, { title: 'A2' })) });
    stack.push({
      label: 'Set due date',
      set: await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, a, { due_date: '2026-10-02' })),
    });
    await writtenElsewhere(t, 'task', a, { due_date: '2026-10-05' });
    expect(await stack.undo(t.ctx)).toEqual({
      label: 'Set due date',
      applied: false,
      kept: { tasks: 1, other: false },
    });
    expect(stack.canRedo).toBe(false);
    expect(await stack.undo(t.ctx)).toEqual({ label: 'Rename', applied: true, kept: null });
    expect(await readTask(t, a)).toMatchObject({ title: 'A', due_date: '2026-10-05' });
  });

  it('[CMD-15] every change counts once, through `version` and the listener alike: a failed undo and a failed redo included, their steps being off the stack (R-288)', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    let heard = 0;
    const stack = new UndoStack({ changed: () => heard++ });
    const counts = () => [stack.version, heard];
    stack.push({ label: 'Rename', set: await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, a, { title: 'A2' })) });
    expect(counts()).toEqual([1, 1]);
    const failing = {
      ...t.ctx,
      storage: {
        ...t.storage,
        mutate: async () => {
          throw new Error('disk full');
        },
      },
    };
    await expect(stack.undo(failing)).rejects.toThrow('disk full');
    expect([...counts(), stack.canUndo]).toEqual([2, 2, false]);
    stack.push({ label: 'Rename again', set: await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, a, { title: 'A3' })) });
    await stack.undo(t.ctx);
    expect([...counts(), stack.canRedo]).toEqual([4, 4, true]);
    await expect(stack.redo(failing)).rejects.toThrow('disk full');
    expect([...counts(), stack.canRedo]).toEqual([5, 5, false]);
  });
});
