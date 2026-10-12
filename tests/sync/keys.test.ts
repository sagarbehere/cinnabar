import { afterEach, describe, expect, it } from 'vitest';
import { maintenance } from '../../packages/core/src/maintenance';
import { createProperty, renamePropertyKey } from '../../packages/core/src/operations/properties';
import { loadSchema, queryTasks } from '../../packages/core/src/query';
import { inTx, setPropertyTx } from '../../packages/core/src/tasks';
import { storedRows, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [DATA-39] Two devices each make a property with one key (Q29, ADR 087 decision 2).

let sync: Replicas;
afterEach(() => sync?.close());

const two = async () => {
  sync = await createReplicas(['mac-studio', 'iphone']);
  return [sync.devices['mac-studio'] as TestCore, sync.devices.iphone as TestCore] as const;
};
const properties = async (t: TestCore) => (await storedRows(t, 'property_def')).map((r) => [r.id, r.key, r.name, r.updated_by ?? null]).sort();

describe('two properties with one key, on two replicas', () => {
  it('[DATA-39] made offline on each device, repaired on each at once: both converge, every value kept', async () => {
    const [mac, phone] = await two();
    const task = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await createProperty(tx, mac.ctx, await mac.schema(), { key: 'priority', name: 'Priority', type: 'text' })));
      await inTx(mac.ctx, async (tx) => setPropertyTx(tx, mac.ctx, await mac.schema(), task, 'priority', 'high'));
      await inTx(phone.ctx, async (tx) => void (await createProperty(tx, phone.ctx, await phone.schema(), { key: 'priority', name: 'Priority', type: 'number' })));
      await inTx(phone.ctx, async (tx) => setPropertyTx(tx, phone.ctx, await phone.schema(), task, 'priority', 3));
    });
    await sync.concurrently(async () => {
      await maintenance(mac.ctx);
      await maintenance(phone.ctx);
    });
    expect(await properties(phone)).toEqual(await properties(mac));
    expect((await properties(mac)).map(([, key]) => key).sort()).toEqual(['priority', 'priority_2']);
    for (const device of [mac, phone]) {
      const [row] = await queryTasks(device.ctx, await loadSchema(device.ctx), { ids: [task] });
      expect([row!.priority, row!.priority_2].sort()).toEqual([3, 'high'].sort());
    }
  });

  it('[DATA-39] a rename to a key races a creation of it: repaired on each device at once, both converge', async () => {
    const [mac, phone] = await two();
    let prio = '';
    await inTx(mac.ctx, async (tx) => void (prio = await createProperty(tx, mac.ctx, await mac.schema(), { key: 'prio', name: 'Prio', type: 'text' })));
    await sync.settled();
    await sync.concurrently(async () => {
      await inTx(mac.ctx, async (tx) => void (await renamePropertyKey(tx, mac.ctx, await mac.schema(), { id: prio, key: 'priority' })));
      await inTx(phone.ctx, async (tx) => void (await createProperty(tx, phone.ctx, await phone.schema(), { key: 'priority', name: 'Priority', type: 'number' })));
    });
    await sync.concurrently(async () => {
      await maintenance(mac.ctx);
      await maintenance(phone.ctx);
    });
    expect(await properties(phone)).toEqual(await properties(mac));
    expect((await properties(mac)).map(([, key]) => key).sort()).toEqual(['priority', 'priority_2']);
  });
});
