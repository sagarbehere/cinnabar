import { describe, expect, it } from 'vitest';
import { movingBlock } from './ordering';
import { descendantIds, queryTasks } from './query';
import { deleteTaskTx, inTx, listTrash, moveTaskTx, trashedBranch } from './tasks';
import { trashed } from './lifecycle';
import { createTestCore, readTask, type TestCore } from './testing';
import { MAX_DEPTH } from './tree';

/** Writes a parent as a synced change would, bypassing core's own checks. */
const synced = (t: TestCore, id: string, parent_id: string) => t.storage.mutate([{ type: 'update', table: 'task', id, values: { parent_id } }]);

// Walks of the stored tree (R-09): each ends on a parent cycle that sync made, before maintenance() repairs it.

describe('walking the task tree', () => {
  it('[TREE-08] [FILT-13] the schema’s ancestors are tasks_v’s: none in or below a synced cycle or past MAX_DEPTH, none above a parent that is gone (R-09c)', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    await t.task({ title: 'C', parentId: b });
    await synced(t, a, b); // A ⇄ B, with C below the loop
    const gone = await t.task({ title: 'Gone' });
    await t.task({ title: 'Orphan', parentId: gone });
    await t.storage.mutate([{ type: 'update', table: 'task', id: gone, values: trashed('2026-09-27T10:00:00.000Z') }]); // the parent alone, as sync can (Q32)
    let deep = await t.task({ title: 'Level 0' });
    for (let i = 1; i <= MAX_DEPTH + 1; i++) deep = await t.task({ title: `Level ${i}`, parentId: deep });
    const schema = await t.schema();
    const rows = await queryTasks(t.ctx, schema);
    const differ = rows.filter((r) => JSON.stringify(r.ancestor_ids ?? null) !== JSON.stringify(schema.invert.ancestorIdsOf(r.id) ?? null));
    expect(differ.map((r) => r.title)).toEqual([]);
    // Each case is really there: tasks_v gives these no ancestors, and the orphan none above it.
    expect(rows.filter((r) => r.ancestor_ids == null).map((r) => r.title).sort()).toEqual(['A', 'B', 'C', `Level ${MAX_DEPTH + 1}`]);
    expect(rows.find((r) => r.title === 'Orphan')?.ancestor_ids).toEqual([]);
  });

  it('[TREE-08] down and up through a synced cycle, the walks end and name each task once', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await synced(t, a, b); // with B under A: a loop

    expect((await descendantIds(t.ctx, a)).sort()).toEqual([b, c].sort());
    expect(await descendantIds(t.ctx, x)).toEqual([]);
    const block = await movingBlock(t.ctx, [c]);
    expect(block).toEqual([c]);
  });

  it('[TREE-08] [UI-10] a task in a synced cycle counts the open tasks below it once each', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await synced(t, a, b);
    const counts = Object.fromEntries((await queryTasks(t.ctx, await t.schema(), { ids: [a, b, c] })).map((r) => [r.id, r.open_descendant_count]));
    expect(counts).toEqual({ [a]: 2, [b]: 2, [c]: 0 });
  });

  it('[TREE-08] [UI-63] a deleted branch that sync made into a cycle in the Trash: the walks end', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, x));
    await synced(t, a, b); // A and B, deleted together, now under each other
    expect((await trashedBranch(t.ctx, a)).ids.sort()).toEqual([a, b].sort());
    expect((await listTrash(t.ctx)).map((r) => [r.title, r.subtasks])).toEqual([['X', 0]]);
  });

  it('[TREE-08] [TREE-15] a task moved to the top level out of a synced cycle takes its nearest yes/no value, and the walk ends', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B', parentId: a, someday: true });
    const c = await t.task({ title: 'C', parentId: b, someday: false });
    const d = await t.task({ title: 'D', parentId: c });
    await synced(t, a, d); // A under D: a loop of four, with C's own value nearer to A than B's
    await inTx(t.ctx, (tx) => moveTaskTx(tx, t.ctx, a, null));
    expect((await readTask(t, a))?.someday).toBe(false);
  });
});
