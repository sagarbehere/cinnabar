// The Trash (ADR 033): deleting, listing, restoring and deleting forever.
import { describe, expect, it } from 'vitest';
import { exportData } from './export';
import { queryTasks } from './query';
import { addTagTx, deleteTaskTx, inTx, listTrash } from './tasks';
import { emptyTrash, purgeTask, restoreTask } from './operations/trash';
import { createTestCore, storedRows, type TestCore } from './testing';
import { revert } from './tx';

const live = async (t: TestCore) => (await queryTasks(t.ctx, await t.schema())).map((r) => r.title).sort();
/** A task's stored lifecycle column (docs/architecture.md §4 rule 6), which reads don't all show. */
const column = async (t: TestCore, id: string, c: string) => (await storedRows(t, 'task', { id }))[0]?.[c];
const del = (t: TestCore, id: string) => inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, id));
const trashRows = async (t: TestCore) => (await listTrash(t.ctx)).map((r) => `${r.title}+${r.subtasks}`);

/** Plan trip > (Book flights, Pack > Buy adapter), plus Other. */
async function tree(t: TestCore) {
  const plan = await t.task({ title: 'Plan trip' });
  const flights = await t.task({ title: 'Book flights', parentId: plan });
  const pack = await t.task({ title: 'Pack', parentId: plan });
  const adapter = await t.task({ title: 'Buy adapter', parentId: pack });
  const other = await t.task({ title: 'Other' });
  return { plan, flights, pack, adapter, other };
}

describe('trash', () => {
  it('[DATA-37] [TREE-13] deleting records one deleted_at for the task and its subtree', async () => {
    const t = createTestCore();
    const { plan, flights, adapter, other } = await tree(t);
    await del(t, plan);
    const at = await column(t, plan, 'deleted_at');
    expect(at).toMatch(/^2026-09-27T/);
    expect(await column(t, flights, 'deleted_at')).toBe(at);
    expect(await column(t, adapter, 'deleted_at')).toBe(at);
    expect(await column(t, other, 'deleted_at')).toBeNull();
    expect(await column(t, plan, 'purged_at')).toBeNull();
  });

  it('[UI-63] the Trash lists each deleted branch once, newest first, undated ones last', async () => {
    const t = createTestCore();
    const { plan, adapter, other } = await tree(t);
    await del(t, adapter); // on its own, first
    await del(t, plan); // later, with the rest of the branch
    const old = await t.task({ title: 'Old' });
    await t.storage.mutate([{ type: 'update', table: 'task', id: old, values: { isDeleted: 1 } }]); // before the Trash existed
    expect(await trashRows(t)).toEqual(['Plan trip+2', 'Buy adapter+0', 'Old+0']);
    expect((await listTrash(t.ctx)).at(-1)?.deletedAt).toBeNull();
    expect(await live(t)).toEqual(['Other']);
    void other;
  });

  it('[TREE-16] restore brings back the task and the subtasks deleted with it, in their old place', async () => {
    const t = createTestCore();
    const { plan, pack, adapter } = await tree(t);
    await del(t, adapter);
    await del(t, pack);
    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: pack }));
    expect(await live(t)).toEqual(['Book flights', 'Other', 'Pack', 'Plan trip']); // the adapter was deleted on its own: it stays
    expect(await column(t, pack, 'parent_id')).toBe(plan);
    expect(await column(t, pack, 'deleted_at')).toBeNull();
    expect(await trashRows(t)).toEqual(['Buy adapter+0']);
  });

  it('[TREE-16] a task whose parent is in the Trash comes back at the top level, in the Inbox', async () => {
    const t = createTestCore();
    const { plan, pack } = await tree(t);
    await del(t, pack);
    await del(t, plan);
    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: pack }));
    expect(await column(t, pack, 'parent_id')).toBeNull();
    expect(await column(t, pack, 'inbox')).toBe(1);
    expect(await live(t)).toEqual(['Buy adapter', 'Other', 'Pack']);
  });

  it('[TREE-17] delete forever hides the branch everywhere, and can be undone; empty trash does all', async () => {
    const t = createTestCore();
    const { plan, flights, other } = await tree(t);
    await del(t, plan);
    await del(t, other);
    const set = await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: plan }));
    expect(await column(t, flights, 'purged_at')).toMatch(/^2026-09-27T/);
    expect(await trashRows(t)).toEqual(['Other+0']);
    await expect(inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: plan }))).rejects.toThrow('That task isn’t in the Trash.');
    await revert(t.ctx, set); // Undo
    expect(await trashRows(t)).toEqual(['Other+0', 'Plan trip+3']);
    await inTx(t.ctx, (tx) => emptyTrash(tx, t.ctx));
    expect(await listTrash(t.ctx)).toEqual([]);
    expect(await live(t)).toEqual([]);
  });

  it('[EXP-05] export keeps tasks in the Trash but leaves out those deleted forever, with their tags', async () => {
    const t = createTestCore();
    const { plan, other } = await tree(t);
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, plan, 'travel'));
    await del(t, plan);
    await del(t, other);
    await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: plan }));
    const file = await exportData(t.ctx);
    expect(file.tables.task?.map((r) => r.title)).toEqual(['Other']);
    expect(file.tables.task_tag).toEqual([]);
  });
});
