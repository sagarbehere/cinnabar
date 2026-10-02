import { describe, expect, it } from 'vitest';
import { maintenance } from './maintenance';
import { createTestCore } from './testing';
import { ensureBuiltinViews } from './views';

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

  it('[TREE-09] repairs a cycle that arrived by sync, then finds nothing more to do', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    await t.storage.mutate([{ type: 'update', table: 'task', id: a, values: { parent_id: b } }]); // as a synced change would
    expect((await maintenance(t.ctx)).cycles).toHaveLength(1);
    expect(await maintenance(t.ctx)).toEqual({ retiredViews: 0, cycles: [] });
  });
});
