import { describe, expect, it } from 'vitest';
import { maintenance } from './maintenance';
import { createTestCore } from './testing';
import { inTx } from './tasks';
import { ensureBuiltinViews } from './views';
import { createView } from './operations/views';

describe('maintenance (ADR 057)', () => {
  it('[TREE-09] [VIEW-02] on clean data the repairs write nothing', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    const parent = await t.task({ title: 'Home' });
    await t.task({ title: 'Fix the gutter', parentId: parent });
    let writes = 0;
    const counted = { ...t.ctx, storage: { ...t.storage, mutate: (...a: Parameters<typeof t.storage.mutate>) => (writes++, t.storage.mutate(...a)) } };
    expect(await maintenance(counted)).toEqual({ retiredViews: 0, cycles: [] });
    expect(writes).toBe(0);
  });

  it('[VIEW-02] retires a built-in view this version no longer has (one an older version made), once', async () => {
    const t = createTestCore();
    await ensureBuiltinViews(t.ctx);
    let old = '';
    await inTx(t.ctx, async (tx) => void (old = await createView(tx, t.ctx, await t.schema(), { pinned: true, name: 'Old built-in', filter: { all: [] } })));
    await t.storage.mutate([{ type: 'update', table: 'view', id: old, values: { is_builtin: 1 } }]); // as an older version wrote it
    expect((await maintenance(t.ctx)).retiredViews).toBe(1);
    expect((await maintenance(t.ctx)).retiredViews).toBe(0);
  });

  it('[TREE-09] repairs a cycle that arrived by sync, then finds nothing more to do', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    await t.storage.mutate([{ type: 'update', table: 'task', id: a, values: { parent_id: b } }]); // as a synced change would
    expect((await maintenance(t.ctx)).cycles).toHaveLength(1);
    expect(await maintenance(t.ctx)).toEqual({ retiredViews: 0, cycles: [] });
  });
});
