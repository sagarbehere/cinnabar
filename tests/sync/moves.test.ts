import { afterEach, describe, expect, it } from 'vitest';
import { startAccount } from '../../packages/core/src/maintenance';
import { builtinViewId } from '../../packages/core/src/ids';
import { indentTasks, moveToView, outdentTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { inTx } from '../../packages/core/src/tasks';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { readTask, runOp } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DROP-01] [CMD-08] Moving tasks into a view and indenting them, while another device edits the same
// tasks, on real Evolu replicas (§4 rule 10, R-109).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('moves on two replicas', () => {
  it('[DROP-01] a task moved into Today on one device while the other renames it: both changes survive on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    await startAccount(mac.ctx, { created: true });
    const id = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, moveToView, { ids: [id], viewId: builtinViewId(mac.ctx, 'today') });
      await runOp(phone, updateTask, { id, patch: { title: 'Plan the trip' } });
    });
    for (const device of [mac, phone]) expect(await readTask(device, id)).toMatchObject({ title: 'Plan the trip', do_date: FIXTURE_TODAY });
  });

  it('[CMD-08] two neighbours indented at once on two devices: both agree on one tree, each under the task above it', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const [a, b, c] = [await mac.task({ title: 'A' }), await mac.task({ title: 'B' }), await mac.task({ title: 'C' })];
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => indentTasks(tx, mac.ctx, { ids: [b] }));
      await inTx(phone.ctx, (tx) => indentTasks(tx, phone.ctx, { ids: [c] }));
    });
    for (const device of [mac, phone]) {
      expect((await readTask(device, b)).parent_id).toBe(a);
      expect((await readTask(device, c)).parent_id).toBe(b);
    }
  });

  it('[CMD-08] a subtask outdented on one device while the other renames it: it is the next sibling of its old parent, renamed, on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const a = await mac.task({ title: 'A' });
    const b = await mac.task({ title: 'B', parentId: a });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => outdentTasks(tx, mac.ctx, { ids: [b] }));
      await runOp(phone, updateTask, { id: b, patch: { title: 'B, renamed' } });
    });
    for (const device of [mac, phone]) expect(await readTask(device, b)).toMatchObject({ parent_id: null, title: 'B, renamed' });
  });
});
