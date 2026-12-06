import { describe, expect, it, vi } from 'vitest';
import { seedThenRepair, createTestCore, storedRows, writtenElsewhere, runOp } from './testing';
import {
  maintenance,
  MAX_REPAIR_PASSES,
  NO_REPAIRS,
  repairToast,
  repeatPasses,
  type MaintenanceReport,
} from './maintenance';
import { REPAIR_DEVICE } from './app-info';
import { getView, loadViews, seedNewAccount } from './views';
import { createView } from './operations/views';
import { createProperty } from './operations/properties';
import { taskPropId } from './ids';

/** `maintenance()` over `t`, counting its writes through the storage it is given. */
async function writesOf(t: ReturnType<typeof createTestCore>) {
  let writes = 0;
  const counted = {
    ...t.ctx,
    storage: {
      ...t.storage,
      // arch-exception(test-storage): it counts maintenance()'s writes through the storage it is given; it writes nothing itself.
      mutate: (...a: Parameters<typeof t.storage.mutate>) => (writes++, t.storage.mutate(...a)),
    },
  };
  return { report: await maintenance(counted), writes };
}

describe('maintenance (ADR 057)', () => {
  it('[TREE-09] [VIEW-02] on clean data the repairs write nothing', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const parent = await t.task({ title: 'Home' });
    await t.task({ title: 'Fix the gutter', parentId: parent });
    expect(await writesOf(t)).toEqual({ report: NO_REPAIRS, writes: 0 });
  });

  it('[DATA-06] [DATA-41] [DATA-50] values this version can’t read are never written over: a status, an instant, a value’s shape (ADR 251)', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const p = await runOp(t, createProperty, { key: 'context', name: 'Context', type: 'text' });
    const id = await t.task({ title: 'Plan trip' });
    await writtenElsewhere(t, 'task', id, {
      status: 'cancelled',
      completed_at: '2026-09-27T08:00:00.000Z',
      due_date: '2026-11-09',
      due_time: '17:00',
      due_zone: 'Europe/Stockholm',
      due_at: 'at five',
    });
    await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, id, p), {
      task_id: id,
      property_id: p,
      value: '{"rich":"Phone"}',
      isDeleted: 0,
    });
    expect(await writesOf(t)).toEqual({ report: NO_REPAIRS, writes: 0 });
  });

  it('[VIEW-02] leaves alone a built-in view this version doesn’t know: a newer version made it (ADR 083)', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const newer = await runOp(t, createView, { pinned: true, name: 'Next week', filter: { all: [] } });
    await writtenElsewhere(t, 'view', newer, { is_builtin: 1 }); // as a newer version, synced here, wrote it
    await maintenance(t.ctx);
    expect((await getView(t.ctx, newer)).is_builtin).toBe(true);
  });

  it('[VIEW-02] a device opening an account writes nothing; one creating it writes the built-in views once (ADR 083)', async () => {
    const opened = createTestCore();
    const writes = vi.spyOn(opened.storage, 'mutate');
    await seedThenRepair(opened.ctx, { created: false });
    expect(writes).not.toHaveBeenCalled();
    expect(await loadViews(opened.ctx)).toEqual([]);
    const created = createTestCore();
    await seedThenRepair(created.ctx, { created: true });
    expect((await loadViews(created.ctx)).filter((v) => v.is_builtin)).toHaveLength(7);
  });

  it('[TREE-09] repairs a cycle that arrived by sync, then finds nothing more to do', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // as a synced change would
    const repaired = await maintenance(t.ctx);
    expect(repaired.cycles).toHaveLength(1);
    expect(repairToast(repaired)).toMatch(/^Moved “[ab]” to the top level to fix a conflict between devices\.$/); // ADR 086
    const clean = await maintenance(t.ctx);
    expect(clean).toEqual(NO_REPAIRS);
    expect(repairToast(clean)).toBeNull();
  });

  it('[TREE-09] repairs a loop in the Trash too, and names it in no toast (ADR 169)', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    const deletedAt = t.ctx.clock.now();
    await writtenElsewhere(t, [
      // as two devices' moves and a deletion merge
      { table: 'task', id: a, values: { parent_id: b, isDeleted: 1, deleted_at: deletedAt } },
      { table: 'task', id: b, values: { isDeleted: 1, deleted_at: deletedAt } },
    ]);
    const repaired = await maintenance(t.ctx);
    expect(repaired.cycles.map((r) => [r.task, r.inTrash])).toEqual([[[a, b].sort()[0], true]]);
    expect(repairToast(repaired)).toBeNull();
    expect((await maintenance(t.ctx)).cycles).toEqual([]);
  });

  it('[TREE-09] [TREE-18] a loop of a live task and one in the Trash: the lowest id decides, as for any loop (ADR 169)', async () => {
    for (const lowestLive of [true, false]) {
      const t = createTestCore();
      const ids = { one: await t.task({ title: 'one' }), two: await t.task({ title: 'two' }) };
      const [lo, hi] = [ids.one, ids.two].sort();
      const [live, trashed] = lowestLive ? [lo!, hi!] : [hi!, lo!];
      const title = (id: string) => (id === ids.one ? 'one' : 'two');
      await writtenElsewhere(t, [
        { table: 'task', id: live, values: { parent_id: trashed } },
        { table: 'task', id: trashed, values: { parent_id: live, isDeleted: 1, deleted_at: t.ctx.clock.now() } },
      ]);
      const repaired = await maintenance(t.ctx);
      expect(repaired.cycles.map((r) => [r.task, r.inTrash])).toEqual([[lo, !lowestLive]]);
      const rows = new Map((await storedRows(t, 'task')).map((r) => [r.id, r]));
      expect(rows.get(lo!)?.parent_id).toBeNull();
      // the lowest live: it stays, at the top level, named by the toast; the lowest in the Trash: the live one is under a deleted parent, so [TREE-18] sends it there too
      expect(rows.get(live)?.isDeleted ?? 0).toBe(lowestLive ? 0 : 1);
      expect(repairToast(repaired)).toBe(
        lowestLive
          ? `Moved “${title(live)}” to the top level to fix a conflict between devices.`
          : `“${title(live)}” was added to “${title(trashed)}” on another device after it was deleted. It’s in the Trash with it.`,
      );
      expect((await maintenance(t.ctx)).cycles).toEqual([]);
    }
  });

  it('[DATA-09] a repair signs with the reserved label, not this device (ADR 087)', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b', parentId: a });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // as a synced change would
    const [repair] = (await maintenance(t.ctx)).cycles;
    const [moved] = await storedRows(t, 'task', { id: repair!.task });
    expect(moved!.updated_by).toBe('repair');
    expect(REPAIR_DEVICE).toBe('repair');
    expect(t.ctx.device).not.toBe('repair');
  });

  it('repeats a pass until it writes nothing, and adds up what each pass did (ADR 087)', async () => {
    const t = createTestCore();
    const pass = (mixes: string[]): MaintenanceReport => ({ ...NO_REPAIRS, lifecycleMixes: mixes });
    const passes = [pass(['a']), pass(['b', 'c']), pass([])];
    let ran = 0;
    const report = await repeatPasses(t.ctx, async () => passes[ran++]!);
    expect(ran).toBe(3);
    expect(report).toEqual({ ...NO_REPAIRS, lifecycleMixes: ['a', 'b', 'c'] });
  });

  it('stops after the last pass allowed and logs it, when a repair keeps writing (ADR 087)', async () => {
    const t = createTestCore();
    let ran = 0;
    const report = await repeatPasses(t.ctx, async () => (ran++, { ...NO_REPAIRS, lifecycleMixes: ['a'] }));
    expect(ran).toBe(MAX_REPAIR_PASSES);
    expect(report.lifecycleMixes).toHaveLength(MAX_REPAIR_PASSES);
    expect(report.unsettledAfter).toBe(MAX_REPAIR_PASSES); // [UI-113] ADR 243 decision 12: its own line
    expect(t.warnings).toEqual([
      `Repairs still writing after ${MAX_REPAIR_PASSES} passes: one may be undoing another's work.`,
    ]);
  });
});
