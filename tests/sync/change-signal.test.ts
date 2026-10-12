import { afterEach, describe, expect, it, vi } from 'vitest';
import { inTx, updateTaskTx } from '../../packages/core/src/tasks';
import { createSidebarGroup } from '../../packages/core/src/operations/views';
import { readTask, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [SYNC-03] ADR 057: the storage tells the app about every change that arrives by sync, whatever
// time it was made, on real Evolu replicas through a relay (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

/** Counts `onChange` calls on a device from now on. */
function changesOn(t: TestCore) {
  let n = 0;
  t.storage.onChange(() => n++);
  return { count: () => n };
}

describe('the change signal under sync', () => {
  it('[SYNC-03] a change made earlier on another device, offline, still tells this one', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const a = await mac.task({ title: 'Plan trip' });
    const b = await mac.task({ title: 'Book dentist' });
    await sync.settled();
    const seen = changesOn(mac);
    await mac.storage.query({ sql: 'SELECT 1', params: [] }); // the baseline is read
    sync.relay.hold(); // the phone is offline
    await inTx(phone.ctx, (tx) => updateTaskTx(tx, phone.ctx, a, { notes: 'made earlier, offline' }));
    await inTx(mac.ctx, (tx) => updateTaskTx(tx, mac.ctx, b, { notes: 'made later, here' })); // the newest change on the Mac
    const local = seen.count();
    sync.relay.release();
    await sync.settled();
    expect((await readTask(mac, a)).notes).toBe('made earlier, offline');
    // The signal comes from a subscription that re-reads its count after the rows arrive, so it may lag
    // the rows `settled()` compares; waiting (with a timeout) still fails if it never comes.
    await vi.waitFor(() => expect(seen.count()).toBeGreaterThan(local)); // the old max(updatedAt) signal missed exactly this
  });

  it('[SYNC-03] a sidebar group made on another device tells this one', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const seen = changesOn(mac);
    await mac.storage.query({ sql: 'SELECT 1', params: [] });
    await inTx(phone.ctx, async (tx) => {
      await createSidebarGroup(tx, phone.ctx, { name: 'Work' });
    });
    await sync.settled();
    await vi.waitFor(() => expect(seen.count()).toBeGreaterThan(0)); // the signal may lag the rows, as above
  });
});
