import { afterEach, describe, expect, it } from 'vitest';
import { maintenance } from '../../packages/core/src/maintenance';
import { completeTasks, deleteTasks } from '../../packages/core/src/operations/tasks';
import { restoreTask } from '../../packages/core/src/operations/trash';
import { inTx, moveTaskTx } from '../../packages/core/src/tasks';
import { readTask, storedRows, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [TREE-18] A subtask added or moved on one device into a branch another device deleted (Q32, ADR 087 decision 3).

let sync: Replicas;
afterEach(() => sync?.close());

const two = async () => {
  sync = await createReplicas(['mac-studio', 'iphone']);
  return [sync.devices['mac-studio'] as TestCore, sync.devices.iphone as TestCore] as const;
};
/** Every task's stored lifecycle: what the replicas must agree on. */
const lifecycles = async (t: TestCore) =>
  Object.fromEntries((await storedRows(t, 'task')).map((r) => [r.id, [r.isDeleted, r.deleted_at, r.purged_at, r.parent_id]]));
const repairBoth = (mac: TestCore, phone: TestCore) =>
  sync.concurrently(async () => {
    await maintenance(mac.ctx);
    await maintenance(phone.ctx);
  });

describe('a task added to a deleted branch, on two replicas', () => {
  it('[TREE-18] one device deletes a branch, the other adds a subtask offline: on both it is in the Trash with the branch, and comes back with it', async () => {
    const [mac, phone] = await two();
    const trip = await mac.task({ title: 'Plan trip' });
    await mac.task({ title: 'Pack', parentId: trip });
    await sync.settled();
    let hotel = '';
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await deleteTasks(tx, mac.ctx, await mac.schema(), { ids: [trip] })));
      hotel = await phone.task({ title: 'Book hotel', parentId: trip });
    });
    await repairBoth(mac, phone);
    expect(await lifecycles(phone)).toEqual(await lifecycles(mac));
    const rows = await lifecycles(mac);
    expect(rows[hotel]).toEqual([1, rows[trip]![1], null, trip]); // the branch's deleted_at
    await inTx(phone.ctx, (tx) => restoreTask(tx, phone.ctx, { id: trip }));
    await sync.settled();
    expect((await readTask(mac, hotel)).parent_id).toBe(trip);
  });

  it('[TREE-18] one device moves a task into a branch the other deletes: on both it is in the Trash with the branch', async () => {
    const [mac, phone] = await two();
    const trip = await mac.task({ title: 'Plan trip' });
    const hotel = await mac.task({ title: 'Book hotel' });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => moveTaskTx(tx, mac.ctx, hotel, trip));
      await inTx(phone.ctx, async (tx) => void (await deleteTasks(tx, phone.ctx, await phone.schema(), { ids: [trip] })));
    });
    await repairBoth(mac, phone);
    expect(await lifecycles(phone)).toEqual(await lifecycles(mac));
    const rows = await lifecycles(mac);
    expect(rows[hotel]).toEqual([1, rows[trip]![1], null, trip]);
  });

  it('[TREE-11] one device completes a branch, the other adds a subtask: it stays open under the done task, and nothing is repaired', async () => {
    const [mac, phone] = await two();
    const trip = await mac.task({ title: 'Plan trip' });
    await mac.task({ title: 'Pack', parentId: trip });
    await sync.settled();
    let hotel = '';
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await completeTasks(tx, mac.ctx, await mac.schema(), { ids: [trip], subtasks: 'all' })));
      hotel = await phone.task({ title: 'Book hotel', parentId: trip });
    });
    let repaired = 0;
    await sync.concurrently(async () => {
      for (const t of [mac, phone]) repaired += (await maintenance(t.ctx)).orphans.length;
    });
    expect(repaired).toBe(0);
    for (const t of [mac, phone]) {
      expect((await readTask(t, trip)).status).toBe('done');
      expect((await readTask(t, hotel)).status).toBe('open');
    }
  });
});
