import { afterEach, describe, expect, it } from 'vitest';
import { maintenance } from '../../packages/core/src/maintenance';
import { changePropertyType, createProperty } from '../../packages/core/src/operations/properties';
import { inTx, setPropertyTx } from '../../packages/core/src/tasks';
import { readTask, storedRows, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [DATA-41] A type change on one device races a value write on another (R-51, ADR 088 decision 1), on
// real Evolu replicas (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

describe('a type change racing a value write', () => {
  it('[DATA-41] select → multi-select on one device while the other sets an option: both end with it as a list, the same rows', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    await inTx(mac.ctx, async (tx) => void (await createProperty(tx, mac.ctx, await mac.schema(), { key: 'f', name: 'F', type: 'select', options: [{ label: 'A' }, { label: 'B' }] })));
    const task = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    const old = await phone.schema();
    const p = old.properties[0]!;
    const a = p.options.find((o) => o.label === 'A')!.id;
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await changePropertyType(tx, mac.ctx, await mac.schema(), { id: p.id, type: 'multi_select' })));
      await inTx(phone.ctx, (tx) => setPropertyTx(tx, phone.ctx, old, task, 'f', a));
    });
    await sync.concurrently(async () => {
      await maintenance(mac.ctx);
      await maintenance(phone.ctx);
    });
    const rows = async (t: TestCore) => (await storedRows(t, 'task_option', { task_id: task })).map((r) => [r.id, r.option_id, r.isDeleted]);
    expect(await rows(phone)).toEqual(await rows(mac));
    for (const t of [mac, phone]) expect((await readTask(t, task)).f).toEqual([a]);
  });
});
