import { afterEach, describe, expect, it } from 'vitest';
import { UndoStack } from '../../packages/core/src/commands/undo';
import { exportData } from '../../packages/core/src/export';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { purgeTask } from '../../packages/core/src/operations/trash';
import { createTaskTx, deleteTaskTx, inTx, listTrash, updateTaskTx } from '../../packages/core/src/tasks';
import { liveTasks, readTask, storedRows, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [CMD-15] [CMD-17] ADR 080: undo under sync, on real Evolu replicas through a relay (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

describe('undo under sync', () => {
  it('[CMD-15] [UI-63] a creation undone on one device is gone for good on the other: not in its Trash or its export; redo brings it back there', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const undo = new UndoStack();
    const schema = await mac.schema();
    let id = '';
    const set = await inTx(mac.ctx, async (tx) => {
      id = await createTaskTx(tx, mac.ctx, schema, { title: 'Buy milk' });
    });
    undo.push({ label: 'New task “Buy milk”', set });
    await sync.settled();
    expect((await liveTasks(phone)).map((r) => r.id)).toContain(id);

    await undo.undo(mac.ctx);
    await sync.settled();
    expect((await liveTasks(phone)).map((r) => r.id)).not.toContain(id);
    expect(await listTrash(phone.ctx)).toEqual([]);
    expect(((await exportData(phone.ctx)).tables.task ?? []).map((r) => r.id)).not.toContain(id);

    await undo.redo(mac.ctx);
    await sync.settled();
    expect((await liveTasks(phone)).map((r) => r.id)).toContain(id);
    expect(await listTrash(phone.ctx)).toEqual([]);
  });

  it('[CMD-15] [CMD-46] A sets due Friday, B sets Monday, A undoes: due stays Monday, and A is told', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const id = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    const undo = new UndoStack();
    undo.push({ label: 'Set due date', set: await inTx(mac.ctx, (tx) => updateTaskTx(tx, mac.ctx, id, { due_date: '2026-10-02' })) });
    await sync.settled();
    await inTx(phone.ctx, (tx) => updateTaskTx(tx, phone.ctx, id, { due_date: '2026-10-05' }));
    await sync.settled();
    expect(await undo.undo(mac.ctx)).toEqual({ label: 'Set due date', applied: false, kept: { tasks: 1, other: false } });
    await sync.settled();
    expect([(await readTask(mac, id)).due_date, (await readTask(phone, id)).due_date]).toEqual(['2026-10-05', '2026-10-05']);
  });

  it('[CMD-15] [DATA-37] A deletes, B deletes it forever, A undoes: it stays deleted forever, never visible and purged at once', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const id = await mac.task({ title: 'Old plan' });
    await sync.settled();
    const undo = new UndoStack();
    undo.push({ label: 'Delete', set: await inTx(mac.ctx, (tx) => deleteTaskTx(tx, mac.ctx, id)) });
    await sync.settled();
    await inTx(phone.ctx, (tx) => purgeTask(tx, phone.ctx, { id }));
    await sync.settled();
    expect((await undo.undo(mac.ctx))?.applied).toBe(false);
    await sync.settled();
    for (const t of [mac, phone]) {
      const [row] = await storedRows(t, 'task', { id });
      expect(row ? lifecycleOf(row) : null).toBe('gone');
      expect(row?.isDeleted).toBe(1);
    }
  });
});

