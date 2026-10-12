import { describe, expect, it } from 'vitest';
import { movingBlock } from './ordering';
import { descendantIds } from './query';
import { createTestCore } from './testing';

// Walks of the stored tree (R-09): each ends on a parent cycle that sync made, before maintenance() repairs it.

describe('walking the task tree', () => {
  it('[TREE-08] down and up through a synced cycle, the walks end and name each task once', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'X' });
    const a = await t.task({ title: 'A', parentId: x });
    const b = await t.task({ title: 'B', parentId: a });
    const c = await t.task({ title: 'C', parentId: b });
    await t.storage.mutate([{ type: 'update', table: 'task', id: a, values: { parent_id: b } }]); // with B under A: a loop

    expect((await descendantIds(t.ctx, a)).sort()).toEqual([b, c].sort());
    expect(await descendantIds(t.ctx, x)).toEqual([]);
    const block = await movingBlock(t.ctx, [c]);
    expect(block).toEqual([c]);
  });
});
