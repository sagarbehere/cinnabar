import { taskPropId } from './ids';
import { createProperty } from './operations/properties';
import { describe, expect, it } from 'vitest';
import { movingBlock } from './ordering';
import { descendantIds, queryTasks } from './query';
import { inTx } from './tx';
import { deleteTaskTx, listTrash, moveTaskTx, trashedBranch } from './tasks';
import { trashed } from './lifecycle';
import { createTestCore, readTask, type TestCore, writtenElsewhere, runOp } from './testing';
import { MAX_DEPTH } from './tree';

// Walks of the stored tree (R-09): each ends on a parent cycle that sync made, before maintenance() repairs it.

describe('walking the task tree', () => {
  it('[TREE-08] [FILT-13] the schema’s ancestors are tasks_v’s: none in or below a synced cycle or past MAX_DEPTH, none above a parent that is gone (R-09c)', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    await t.task({ title: 'C', parentId: b });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with C below the loop
    const gone = await t.task({ title: 'Gone' });
    await t.task({ title: 'Orphan', parentId: gone });
    await writtenElsewhere(t, 'task', gone, trashed('2026-09-27T10:00:00.000Z')); // the parent alone, as sync can (Q32)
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
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // with B under A: a loop

    expect((await descendantIds(t.ctx, a)).sort()).toEqual([b, c].sort());
    expect(await descendantIds(t.ctx, x)).toEqual([]);
    const block = await movingBlock(t.ctx, [c]);
    expect(block).toEqual([c]);
  });

  it('[TREE-08] [TREE-02] tasks selected in and below a synced cycle each move as their own top, as tasks_v gives them no ancestors (R-09d)', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with C below the loop
    expect((await movingBlock(t.ctx, [c, b, a])).sort()).toEqual([a, b, c].sort());
    // In a sound branch a selected subtask still goes with its parent.
    const y = await t.task({ title: 'Y' });
    const z = await t.task({ title: 'Z', parentId: y });
    expect(await movingBlock(t.ctx, [z, y])).toEqual([y]);
  });

  it('[TREE-08] [UI-10] a task in a synced cycle counts the open tasks below it once each', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await writtenElsewhere(t, 'task', a, { parent_id: b });
    const counts = Object.fromEntries((await queryTasks(t.ctx, await t.schema(), { ids: [a, b, c] })).map((r) => [r.id, r.open_descendant_count]));
    expect(counts).toEqual({ [a]: 2, [b]: 2, [c]: 0 });
  });

  it('[TREE-08] [UI-63] a deleted branch that sync made into a cycle in the Trash: the walks end', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, x));
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // A and B, deleted together, now under each other
    expect((await trashedBranch(t.ctx, a)).ids.sort()).toEqual([a, b].sort());
    expect((await listTrash(t.ctx)).map((r) => [r.title, r.subtasks])).toEqual([['X', 0]]);
  });

  describe('[TREE-08] [TREE-15] a task moved to the top level keeps the yes/no values tasks_v shows it, wherever its walk up ends (R-09d)', () => {
    /** Moves `id` to the top level and returns its Someday before and after. */
    const moveToTop = async (t: TestCore, id: string) => {
      const before = (await readTask(t, id))?.someday;
      await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, id, { parent: null })));
      return { before, after: (await readTask(t, id))?.someday };
    };

    it('in a synced cycle: tasks_v shows its own value, so a Someday inside the loop isn’t taken', async () => {
      const t = createTestCore();
      const a = await t.task({ title: 'A' });
      const b = await t.task({ title: 'B', parentId: a });
      const c = await t.task({ title: 'C', parentId: b, someday: true });
      await writtenElsewhere(t, 'task', a, { parent_id: c }); // A under C: a loop of three, with C's Someday nearest to A
      expect(await moveToTop(t, a)).toEqual({ before: false, after: false });
    });

    it('below a synced cycle: nothing above it counts', async () => {
      const t = createTestCore();
      const a = await t.task({ title: 'A', someday: true });
      const b = await t.task({ title: 'B', parentId: a });
      const e = await t.task({ title: 'E', parentId: b });
      await writtenElsewhere(t, 'task', a, { parent_id: b }); // A ⇄ B, with E below the loop
      expect(await moveToTop(t, e)).toEqual({ before: false, after: false });
    });

    it('past MAX_DEPTH: nothing above it counts', async () => {
      const t = createTestCore();
      let deep = await t.task({ title: 'Level 0' });
      deep = await t.task({ title: 'Level 1', parentId: deep, someday: true });
      for (let i = 2; i <= MAX_DEPTH + 1; i++) deep = await t.task({ title: `Level ${i}`, parentId: deep });
      expect(await moveToTop(t, deep)).toEqual({ before: false, after: false });
    });

    it('[DATA-15] a value above it that isn’t JSON reads as not set, so the one tasks_v shows from further up becomes its own (ADR 124 decision 5)', async () => {
      const t = createTestCore();
      const urgent = await runOp(t, createProperty, { key: 'urgent', name: 'Urgent', type: 'boolean' });
      await writtenElsewhere(t, 'property_def', urgent, { inherited: 1 });
      const a = await t.task({ title: 'A', props: { urgent: true } });
      const b = await t.task({ title: 'B', parentId: a });
      const c = await t.task({ title: 'C', parentId: b });
      await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, b, urgent), { task_id: b, property_id: urgent, value: 'yes', isDeleted: 0 }); // not JSON
      expect((await readTask(t, c))?.urgent).toBe(true);
      await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, c, { parent: null })));
      expect((await readTask(t, c))?.urgent).toBe(true);
    });

    it('in a sound branch: its nearest ancestor’s value becomes its own', async () => {
      const t = createTestCore();
      const a = await t.task({ title: 'A', someday: true });
      const b = await t.task({ title: 'B', parentId: a, someday: false });
      const c = await t.task({ title: 'C', parentId: b });
      expect(await moveToTop(t, c)).toEqual({ before: false, after: false });
      const d = await t.task({ title: 'D', parentId: a });
      expect(await moveToTop(t, d)).toEqual({ before: true, after: true });
    });
  });
});
