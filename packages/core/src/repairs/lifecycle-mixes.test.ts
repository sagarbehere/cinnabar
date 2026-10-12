import { describe, expect, it } from 'vitest';
import { lifecycleOf, settledLifecycle } from '../lifecycle';
import { maintenance, repairToast } from '../maintenance';
import { createTestCore, storedRows, type TestCore } from '../testing';

// [DATA-37] A task row whose lifecycle columns disagree (ADR 082 decision 3, ADR 087 decision 4).

const T = '2026-09-27T08:00:00.000Z';
const P = '2026-09-27T09:00:00.000Z';

/** A task whose lifecycle columns are written as given, as an older version or a partial write could leave them. */
async function stored(t: TestCore, values: { isDeleted: 0 | 1 | null; deleted_at: string | null; purged_at: string | null }): Promise<string> {
  const id = await t.task({ title: 'Plan trip' });
  await t.storage.mutate([{ type: 'update', table: 'task', id, values }]);
  return id;
}
const columns = async (t: TestCore, id: string) => {
  const [r] = await storedRows(t, 'task', { id });
  return { isDeleted: r!.isDeleted, deleted_at: r!.deleted_at, purged_at: r!.purged_at, updated_by: r!.updated_by };
};

describe('a task row whose lifecycle columns disagree', () => {
  it('[DATA-37] purged but not marked deleted: marked deleted, its times kept, signed repair, and no toast', async () => {
    const t = createTestCore();
    const id = await stored(t, { isDeleted: 0, deleted_at: T, purged_at: P });
    const report = await maintenance(t.ctx);
    expect(report.lifecycleMixes).toEqual([id]);
    expect(await columns(t, id)).toEqual({ isDeleted: 1, deleted_at: T, purged_at: P, updated_by: 'repair' });
    expect(repairToast(report)).toBeNull();
    expect((await maintenance(t.ctx)).lifecycleMixes).toEqual([]);
  });

  it('[DATA-37] live with a deleted_at: the stray time cleared', async () => {
    const t = createTestCore();
    const id = await stored(t, { isDeleted: 0, deleted_at: T, purged_at: null });
    await maintenance(t.ctx);
    expect(await columns(t, id)).toEqual({ isDeleted: 0, deleted_at: null, purged_at: null, updated_by: 'repair' });
  });

  it('[DATA-37] in the Trash without a time: given the repair’s time, so it stays one branch with what follows it (ADR 090)', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    const child = await t.task({ title: 'Book the ferry', parentId: id });
    await t.storage.mutate([{ type: 'update', table: 'task', id, values: { isDeleted: 1, deleted_at: null, purged_at: null } }]); // the parent only, as a bug could leave it
    await maintenance(t.ctx);
    const parent = await columns(t, id);
    expect(parent).toMatchObject({ isDeleted: 1, purged_at: null, updated_by: 'repair' });
    expect(parent.deleted_at).toMatch(/^2026-09-27T/); // the test clock's day: the repair's time
    expect((await columns(t, child)).deleted_at).toBe(parent.deleted_at); // the orphan repair, after it, copies it ([TREE-18])
  });

  it('[DATA-37] leaves alone every consistent state', async () => {
    const t = createTestCore();
    const states = [
      { isDeleted: 1, deleted_at: T, purged_at: null },
      { isDeleted: 1, deleted_at: T, purged_at: P },
      { isDeleted: 1, deleted_at: null, purged_at: P },
      { isDeleted: 0, deleted_at: null, purged_at: null },
    ] as const;
    const ids = [];
    for (const s of states) ids.push(await stored(t, s));
    expect((await maintenance(t.ctx)).lifecycleMixes).toEqual([]);
    for (const [i, id] of ids.entries()) expect(await columns(t, id)).toMatchObject(states[i]!);
  });

  it('[DATA-37] the rows the repair finds (by SQL) are exactly those the settling rule changes, over every combination, and none reads differently after', async () => {
    const t = createTestCore();
    const all = [];
    for (const isDeleted of [null, 0, 1] as const) for (const deleted_at of [null, T]) for (const purged_at of [null, P]) all.push({ id: await stored(t, { isDeleted, deleted_at, purged_at }), row: { isDeleted, deleted_at, purged_at } });
    const settled = (await maintenance(t.ctx)).lifecycleMixes;
    expect([...settled].sort()).toEqual(all.filter((a) => settledLifecycle(a.row, T) !== null).map((a) => a.id).sort());
    for (const a of all) {
      const [after] = await storedRows(t, 'task', { id: a.id });
      expect(lifecycleOf(after!), JSON.stringify(a.row)).toBe(lifecycleOf(a.row));
    }
  });
});
