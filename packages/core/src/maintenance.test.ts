import { describe, expect, it, vi } from 'vitest';
import { maintenance, MAX_REPAIR_PASSES, repairToast, repeatPasses, startAccount, type MaintenanceReport } from './maintenance';
import { REPAIR_DEVICE } from './app-info';
import { createTestCore, storedRows } from './testing';
import { inTx } from './tasks';
import { getView, loadViews, seedNewAccount } from './views';
import { createView } from './operations/views';

describe('maintenance (ADR 057)', () => {
  it('[TREE-09] [VIEW-02] on clean data the repairs write nothing', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const parent = await t.task({ title: 'Home' });
    await t.task({ title: 'Fix the gutter', parentId: parent });
    let writes = 0;
    const counted = { ...t.ctx, storage: { ...t.storage, mutate: (...a: Parameters<typeof t.storage.mutate>) => (writes++, t.storage.mutate(...a)) } };
    expect(await maintenance(counted)).toEqual({ retiredViews: 0, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] });
    expect(writes).toBe(0);
  });

  it('[VIEW-02] leaves alone a built-in view this version doesn’t know: a newer version made it (ADR 083)', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    let newer = '';
    await inTx(t.ctx, async (tx) => void (newer = await createView(tx, t.ctx, await t.schema(), { pinned: true, name: 'Next week', filter: { all: [] } })));
    await t.storage.mutate([{ type: 'update', table: 'view', id: newer, values: { is_builtin: 1 } }]); // as a newer version, synced here, wrote it
    expect((await maintenance(t.ctx)).retiredViews).toBe(0);
    expect((await getView(t.ctx, newer)).is_builtin).toBe(true);
  });

  it('[VIEW-02] a device opening an account writes nothing; one creating it writes the built-in views once (ADR 083)', async () => {
    const opened = createTestCore();
    const writes = vi.spyOn(opened.storage, 'mutate');
    await startAccount(opened.ctx, { created: false });
    expect(writes).not.toHaveBeenCalled();
    expect(await loadViews(opened.ctx)).toEqual([]);
    const created = createTestCore();
    await startAccount(created.ctx, { created: true });
    expect((await loadViews(created.ctx)).filter((v) => v.is_builtin)).toHaveLength(7);
  });

  it('[TREE-09] repairs a cycle that arrived by sync, then finds nothing more to do', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    await t.storage.mutate([{ type: 'update', table: 'task', id: a, values: { parent_id: b } }]); // as a synced change would
    const repaired = await maintenance(t.ctx);
    expect(repaired.cycles).toHaveLength(1);
    expect(repairToast(repaired)).toMatch(/^Moved “[ab]” to the top level to fix a conflict between devices\.$/); // ADR 086
    const clean = await maintenance(t.ctx);
    expect(clean).toEqual({ retiredViews: 0, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] });
    expect(repairToast(clean)).toBeNull();
  });

  it('[DATA-09] a repair signs with the reserved label, not this device (ADR 087)', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    await t.storage.mutate([{ type: 'update', table: 'task', id: a, values: { parent_id: b } }]); // as a synced change would
    const [repair] = (await maintenance(t.ctx)).cycles;
    const [moved] = await storedRows(t, 'task', { id: repair!.task });
    expect(moved!.updated_by).toBe('repair');
    expect(REPAIR_DEVICE).toBe('repair');
    expect(t.ctx.device).not.toBe('repair');
  });

  it('repeats a pass until it writes nothing, and adds up what each pass did (ADR 087)', async () => {
    const t = createTestCore();
    const passes: MaintenanceReport[] = [{ retiredViews: 1, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] }, { retiredViews: 2, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] }, { retiredViews: 0, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] }];
    let ran = 0;
    const report = await repeatPasses(t.ctx, async () => passes[ran++]!);
    expect(ran).toBe(3);
    expect(report).toEqual({ retiredViews: 3, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] });
  });

  it('stops after the last pass allowed and logs it, when a repair keeps writing (ADR 087)', async () => {
    const t = createTestCore();
    let ran = 0;
    const report = await repeatPasses(t.ctx, async () => (ran++, { retiredViews: 1, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] }));
    expect(ran).toBe(MAX_REPAIR_PASSES);
    expect(report.retiredViews).toBe(MAX_REPAIR_PASSES);
    expect(t.warnings).toEqual([`Repairs still writing after ${MAX_REPAIR_PASSES} passes: one may be undoing another's work.`]);
  });
});
