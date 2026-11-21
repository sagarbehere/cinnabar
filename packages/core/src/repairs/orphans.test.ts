import { describe, expect, it } from 'vitest';
import { maintenance, repairToast } from '../maintenance';
import { restoreTask } from '../operations/trash';
import { inTx } from '../tx';
import { listTrash, trashedBranch } from '../trash';
import { createTestCore, readTask, storedRows, type TestCore, writtenElsewhere } from '../testing';
import { orphanRepairText } from './orphans';

// [TREE-18] A live task under a deleted parent, as sync leaves it (Q32, ADR 087 decision 3).

const DELETED_AT = '2026-09-27T08:00:00.000Z';

/** The parent deleted on another device that hadn't seen `child` yet: only the parent's row changes. */
const deletedElsewhere = (t: TestCore, parent: string, o: { purgedAt?: string; deletedAt?: string | null } = {}) =>
  writtenElsewhere(t, 'task', parent, {
    isDeleted: 1,
    deleted_at: o.deletedAt === undefined ? DELETED_AT : o.deletedAt,
    purged_at: o.purgedAt ?? null,
  });

const lifecycle = async (t: TestCore, id: string) => {
  const [r] = await storedRows(t, 'task', { id });
  return { isDeleted: r!.isDeleted, deleted_at: r!.deleted_at, purged_at: r!.purged_at, updated_by: r!.updated_by };
};

describe('a live task under a deleted parent (Q32)', () => {
  it('[TREE-18] goes to the Trash with the parent’s deleted_at, its subtasks with it, signed repair; restoring the parent brings it back', async () => {
    const t = createTestCore();
    const trip = await t.task({ title: 'Plan trip' });
    const hotel = await t.task({ title: 'Book hotel', parentId: trip });
    const room = await t.task({ title: 'Pick a room', parentId: hotel });
    await deletedElsewhere(t, trip);

    const report = await maintenance(t.ctx);
    expect(report.orphans).toEqual([{ task: hotel, title: 'Book hotel', parentTitle: 'Plan trip', subtasks: [room] }]);
    expect(repairToast(report)).toBe(
      '“Book hotel” was added to “Plan trip” on another device after it was deleted. It’s in the Trash with it.',
    );
    for (const id of [hotel, room])
      expect(await lifecycle(t, id)).toEqual({
        isDeleted: 1,
        deleted_at: DELETED_AT,
        purged_at: null,
        updated_by: 'repair',
      });
    expect((await trashedBranch(t.ctx, trip)).ids.sort()).toEqual([trip, hotel, room].sort());
    expect((await maintenance(t.ctx)).orphans).toEqual([]);

    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: trip }));
    expect((await readTask(t, room)).parent_id).toBe(hotel);
    expect((await readTask(t, hotel)).parent_id).toBe(trip);
  });

  it('[TREE-18] under a parent deleted forever: in the Trash on its own, never deleted forever, and restored to the Inbox', async () => {
    const t = createTestCore();
    const trip = await t.task({ title: 'Plan trip' });
    const hotel = await t.task({ title: 'Book hotel', parentId: trip });
    await deletedElsewhere(t, trip, { purgedAt: '2026-09-27T09:00:00.000Z' });
    await maintenance(t.ctx);
    expect(await lifecycle(t, hotel)).toEqual({
      isDeleted: 1,
      deleted_at: DELETED_AT,
      purged_at: null,
      updated_by: 'repair',
    });
    expect((await listTrash(t.ctx)).map((i) => i.title)).toEqual(['Book hotel']);
    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: hotel }));
    const back = await readTask(t, hotel);
    expect([back.parent_id, back.inbox]).toEqual([null, true]);
  });

  it('[TREE-18] [DATA-37] under a parent in the Trash without a time: the parent gets the repair’s, and the task the same (ADR 090)', async () => {
    const t = createTestCore();
    const trip = await t.task({ title: 'Plan trip' });
    const hotel = await t.task({ title: 'Book hotel', parentId: trip });
    await deletedElsewhere(t, trip, { deletedAt: null });
    await maintenance(t.ctx);
    expect(await lifecycle(t, hotel)).toEqual({
      isDeleted: 1,
      deleted_at: (await lifecycle(t, trip)).deleted_at,
      purged_at: null,
      updated_by: 'repair',
    });
    expect((await lifecycle(t, trip)).deleted_at).not.toBeNull();
    expect((await trashedBranch(t.ctx, trip)).ids.sort()).toEqual([trip, hotel].sort());
  });

  it('[TREE-18] a task whose parent row hasn’t arrived yet is left alone', async () => {
    const t = createTestCore();
    const hotel = await t.task({ title: 'Book hotel' });
    await writtenElsewhere(t, 'task', hotel, { parent_id: t.ctx.ids() }); // its parent is still on its way
    expect((await maintenance(t.ctx)).orphans).toEqual([]);
    expect((await lifecycle(t, hotel)).isDeleted).not.toBe(1);
  });

  it('[TREE-18] several in one pass: one toast with the count', async () => {
    const t = createTestCore();
    const trip = await t.task({ title: 'Plan trip' });
    for (const title of ['Book hotel', 'Pack', 'Buy tickets']) await t.task({ title, parentId: trip });
    await deletedElsewhere(t, trip);
    expect(repairToast(await maintenance(t.ctx))).toBe(
      '3 tasks were added on another device to tasks that had been deleted. They’re in the Trash with them.',
    );
    expect(
      orphanRepairText([
        { task: 'a', title: 'A', parentTitle: 'P', subtasks: [] },
        { task: 'b', title: 'B', parentTitle: 'Q', subtasks: [] },
      ]),
    ).toBe('2 tasks were added on another device to tasks that had been deleted. They’re in the Trash with them.');
  });
});
