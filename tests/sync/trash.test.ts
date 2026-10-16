import { afterEach, describe, expect, it } from 'vitest';
import { maintenance } from '../../packages/core/src/maintenance';
import { deleteTasks } from '../../packages/core/src/operations/tasks';
import { emptyTrash, restoreTask } from '../../packages/core/src/operations/trash';
import { inTx } from '../../packages/core/src/tasks';
import { runOp, storedRows, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [TREE-17] [DATA-37] "Empty trash" on one device while another restores a task from the Trash: the
// lifecycle columns move together (ADR 082), so the devices agree on one whole state, never a mix (R-109).

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** A task's lifecycle columns as stored. */
const lifecycle = async (t: TestCore, id: string) => {
  const [row] = await storedRows(t, 'task', { id });
  return { isDeleted: row!.isDeleted, deleted_at: row!.deleted_at, purged_at: row!.purged_at };
};

describe('the Trash on two replicas', () => {
  it('[TREE-17] [DATA-37] emptied on one device while the other restores a task in it: both agree, restored or deleted forever, never a mix', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip' });
    const child = await mac.task({ title: 'Book train', parentId: id });
    await runOp(mac, deleteTasks, { ids: [id] });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, (tx) => emptyTrash(tx, mac.ctx));
      await inTx(phone.ctx, (tx) => restoreTask(tx, phone.ctx, { id }));
    });
    await sync.concurrently(async () => {
      await maintenance(mac.ctx);
      await maintenance(phone.ctx);
    });
    for (const task of [id, child]) {
      const state = await lifecycle(mac, task);
      expect(await lifecycle(phone, task)).toEqual(state);
      const whole = state.isDeleted === 0
        ? state.deleted_at === null && state.purged_at === null
        : state.deleted_at !== null && state.purged_at !== null;
      expect(whole, JSON.stringify(state)).toBe(true);
    }
  });
});
