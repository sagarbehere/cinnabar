import { afterEach, describe, expect, it } from 'vitest';
import { UndoStack } from '../../packages/core/src/commands/undo';
import { exportData } from '../../packages/core/src/export';
import { createTaskTx, inTx, listTrash } from '../../packages/core/src/tasks';
import { liveTasks, type TestCore } from '../../packages/core/src/testing';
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
});
