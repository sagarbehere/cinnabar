import { afterEach, describe, expect, it } from 'vitest';
import { exportData } from '../../packages/core/src/export';
import { maintenance } from '../../packages/core/src/maintenance';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { purgeTask, restoreTask } from '../../packages/core/src/operations/trash';
import { deleteTaskTx, inTx, listTrash } from '../../packages/core/src/tasks';
import { liveTasks, storedRows, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [DATA-37] ADR 082 (R-48): a task's lifecycle columns move together, on real Evolu replicas (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

/** Where a task is, as every reader on a device sees it: the list, the Trash, the export, and its stored columns. */
async function seenOn(t: TestCore, id: string) {
  const [row] = await storedRows(t, 'task', { id });
  const stored = row ? lifecycleOf(row) : 'gone';
  const consistent = row ? (row.purged_at != null) === (stored === 'gone') && (row.isDeleted === 1) === (stored !== 'live') : true;
  return {
    stored, consistent,
    listed: (await liveTasks(t)).some((r) => r.id === id),
    inTrash: (await listTrash(t.ctx)).some((r) => r.id === id),
    exported: ((await exportData(t.ctx)).tables.task ?? []).some((r) => r.id === id),
  };
}

describe('the lifecycle under sync', () => {
  it('[DATA-37] a restore on one device and a purge on another, at once, end in one state on both, and every reader agrees', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const id = await mac.task({ title: 'Old plan' });
    await inTx(mac.ctx, (tx) => deleteTaskTx(tx, mac.ctx, id));
    await sync.settled();

    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => restoreTask(tx, mac.ctx, { id }));
      await inTx(phone.ctx, (tx) => purgeTask(tx, phone.ctx, { id }));
    });
    const onMac = await seenOn(mac, id);
    expect(await seenOn(phone, id)).toEqual(onMac);
    expect(onMac.consistent).toBe(true); // never visible and purged at once
    expect(onMac).toMatchObject(onMac.stored === 'live'
      ? { listed: true, inTrash: false, exported: true }
      : { listed: false, inTrash: false, exported: false });
  });

  it('[DATA-37] a mixed row an older version left is settled on both devices at once, alike, as every reader already showed it (ADR 087)', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const [mac, phone] = [sync.devices['mac-studio'] as TestCore, sync.devices.iphone as TestCore];
    const id = await mac.task({ title: 'Plan trip' });
    await mac.storage.mutate([{ type: 'update', table: 'task', id, values: { isDeleted: 0, deleted_at: '2026-09-27T08:00:00.000Z', purged_at: '2026-09-27T09:00:00.000Z' } }]); // purged, not marked deleted
    await sync.settled();
    const before = await seenOn(phone, id);
    await sync.concurrently(async () => {
      await maintenance(mac.ctx);
      await maintenance(phone.ctx);
    });
    const [macRow] = await storedRows(mac, 'task', { id });
    expect(await storedRows(phone, 'task', { id })).toEqual([macRow]);
    expect(await seenOn(phone, id)).toEqual({ ...before, consistent: true });
    expect([macRow!.isDeleted, macRow!.updated_by]).toEqual([1, 'repair']);
  });
});
