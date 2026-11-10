import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { completeTasks, moveToView, updateTask } from '../../packages/core/src/operations/tasks';
import { createView } from '../../packages/core/src/operations/views';
import { parseFilter } from '../../packages/filter/src';
import { UndoStack } from '../../packages/core/src/commands/undo';
import { removeRepeat, skipOccurrence } from '../../packages/core/src/operations/repeats';
import { doneCopyId } from '../../packages/core/src/ids';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { inTx } from '../../packages/core/src/tx';
import { readTask, repeatStored, runOp, storedRows, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-17] [DATA-56] [DATA-57] [DATA-58] ADR 200 decisions 24–26 and 28: a recurring task's advance, its dates and count in one
// update, its subtasks and its done copies, on two replicas (the rest of decision 28's outcomes come with unit 7d).

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** A daily series on the Mac with its do date today (FIXTURE_TODAY, 27 Sep 2026), synced. */
async function daily(): Promise<string> {
  const id = await sync.mac.task({ title: 'Water plants', do_date: FIXTURE_TODAY, tags: ['home'] }, { asLeft: true });
  await repeatStored(sync.mac, id, 'FREQ=DAILY');
  await sync.settled();
  return id;
}
const complete = (t: TestCore, id: string) => runOp(t, completeTasks, { ids: [id] });
const rowOn = async (t: TestCore, id: string) => (await storedRows(t, 'task', { id }))[0];
/** [DATA-57] The copies of series `id` on a replica, live ones by id, with their live tags. */
async function copiesOn(t: TestCore, id: string) {
  const copies = (await storedRows(t, 'task')).filter((r) => r.repeat_of === id && lifecycleOf(r) === 'live');
  const tags = async (c: string) => (await storedRows(t, 'task_tag', { task_id: c })).filter((r) => r.isDeleted !== 1).map((r) => r.tag);
  return Promise.all(copies.map(async (c) => ({ id: c.id, status: c.status, tags: await tags(String(c.id)) })));
}
/** The Mac completes the series and undoes it, as a person would (the undo stack). */
async function completedAndUndone(id: string): Promise<void> {
  const undo = new UndoStack();
  undo.push({ label: 'Complete', set: await inTx(sync.mac.ctx, async (tx) => void (await completeTasks(tx, sync.mac.ctx, await sync.mac.schema(), { ids: [id] }))) });
  await undo.undo(sync.mac.ctx);
}

describe('a recurring task completed on two replicas (ADR 200 decision 28)', () => {
  it('[DATA-17] [SYNC-06] both complete the same occurrence: they agree on one advance, the dates and count together', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await complete(sync.phone, id);
    });
    expect(await rowOn(sync.mac, id)).toEqual(await rowOn(sync.phone, id));
    expect(await readTask(sync.mac, id)).toMatchObject({ status: 'open', do_date: '2026-09-28', repeat_done: 1 });
    const copy = doneCopyId(sync.mac.ctx, id, FIXTURE_TODAY);
    for (const t of [sync.mac, sync.phone]) expect(await copiesOn(t, id)).toEqual([{ id: copy, status: 'done', tags: ['home'] }]); // [DATA-57] one copy
    expect(await rowOn(sync.mac, copy)).toEqual(await rowOn(sync.phone, copy));
  });

  it('[DATA-56] [SYNC-06] both complete the same occurrence with a done subtask: one copy of each, and the subtask reset alike', async () => {
    sync = await twoReplicas();
    const id = await daily();
    const step = await sync.mac.task({ title: 'Check the soil', parentId: id });
    await complete(sync.mac, step);
    await sync.settled();
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await complete(sync.phone, id);
    });
    const [copy, subCopy] = [doneCopyId(sync.mac.ctx, id, FIXTURE_TODAY), doneCopyId(sync.mac.ctx, id, FIXTURE_TODAY, step)];
    for (const t of [sync.mac, sync.phone]) {
      expect(await rowOn(t, step)).toMatchObject({ status: 'open', completed_at: null });
      expect(await rowOn(t, subCopy)).toMatchObject({ status: 'done', parent_id: copy, copy_of: step, isDeleted: 0 });
      expect((await storedRows(t, 'task')).filter((r) => r.repeat_of === id && lifecycleOf(r) === 'live')).toHaveLength(2);
    }
    expect(await rowOn(sync.mac, subCopy)).toEqual(await rowOn(sync.phone, subCopy));
  });

  it('[DATA-57] [SYNC-06] D-03: one undoes its completion while the other completes the same occurrence later: one live copy, with its tags', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await sync.concurrently(async () => {
      await completedAndUndone(id);
      await complete(sync.phone, id);
    });
    for (const t of [sync.mac, sync.phone]) {
      expect(await readTask(t, id)).toMatchObject({ do_date: '2026-09-28', repeat_done: 1 });
      expect(await copiesOn(t, id)).toEqual([{ id: doneCopyId(t.ctx, id, FIXTURE_TODAY), status: 'done', tags: ['home'] }]);
    }
  });

  it('[DATA-57] [SYNC-06] D-03: an undone completion synced, the other completes the same occurrence: the copy comes back on both', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await completedAndUndone(id);
    await sync.settled();
    expect(await copiesOn(sync.phone, id)).toEqual([]);
    await complete(sync.phone, id);
    await sync.settled();
    for (const t of [sync.mac, sync.phone]) expect(await copiesOn(t, id)).toEqual([{ id: doneCopyId(t.ctx, id, FIXTURE_TODAY), status: 'done', tags: ['home'] }]);
  });

  it('[DATA-17] [SYNC-06] one completes after the other’s advance arrived: two occurrences, counted twice', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await complete(sync.mac, id);
    await sync.settled();
    await complete(sync.phone, id);
    await sync.settled();
    for (const t of [sync.mac, sync.phone]) expect(await readTask(t, id)).toMatchObject({ status: 'open', do_date: '2026-09-29', repeat_done: 2 });
    expect((await copiesOn(sync.mac, id)).map((c) => c.id).sort()).toEqual([doneCopyId(sync.mac.ctx, id, FIXTURE_TODAY), doneCopyId(sync.mac.ctx, id, '2026-09-28')].sort()); // one per occurrence
  });

  it('[DATA-17] [SYNC-06] one completes while the other edits the title: the series keeps the title and moves on', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await runOp(sync.phone, updateTask, { id, patch: { title: 'Water the plants' } });
    });
    for (const t of [sync.mac, sync.phone]) expect(await readTask(t, id)).toMatchObject({ title: 'Water the plants', do_date: '2026-09-28', repeat_done: 1 });
  });
  it('[DATA-61] [SYNC-06] one skips while the other completes: one copy, and one device’s dates, one occurrence ahead either way', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await sync.concurrently(async () => {
      await inTx(sync.mac.ctx, (tx) => skipOccurrence(tx, sync.mac.ctx, { ids: [id] }).then(() => undefined));
      await complete(sync.phone, id);
    });
    for (const t of [sync.mac, sync.phone]) {
      expect(await readTask(t, id)).toMatchObject({ status: 'open', do_date: '2026-09-28', repeat_done: 1 });
      expect((await copiesOn(t, id)).map((c) => c.id)).toEqual([doneCopyId(t.ctx, id, FIXTURE_TODAY)]);
    }
  });

  it('[DATA-61] [SYNC-06] one completes while the other removes the repeat: open at the next occurrence without a repeat, and one copy', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await inTx(sync.phone.ctx, (tx) => removeRepeat(tx, sync.phone.ctx, { ids: [id] }));
    });
    for (const t of [sync.mac, sync.phone]) {
      expect(await rowOn(t, id)).toMatchObject({ status: 'open', do_date: '2026-09-28', recurrence: null, repeat_done: null }); // the rule and count go together, the removal written later
      expect(await copiesOn(t, id)).toHaveLength(1);
    }
  });
  it('[DROP-13] [SYNC-06] both drop the same occurrence on a view that tags it: one copy, tagged, and the series untagged', async () => {
    sync = await twoReplicas();
    const id = await daily();
    const r = parseFilter('done & #errand', (await sync.mac.schema()).filter);
    if (!r.ok) throw new Error(r.error.message);
    const view = await runOp(sync.mac, createView, { pinned: true, name: 'Errands done', filter: r.filter });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(sync.mac, moveToView, { ids: [id], viewId: view });
      await runOp(sync.phone, moveToView, { ids: [id], viewId: view });
    });
    for (const t of [sync.mac, sync.phone]) {
      expect(await copiesOn(t, id)).toEqual([{ id: doneCopyId(t.ctx, id, FIXTURE_TODAY), status: 'done', tags: expect.arrayContaining(['home', 'errand']) as unknown }]);
      expect((await readTask(t, id)).tags).toEqual(['home']);
    }
  });
});
