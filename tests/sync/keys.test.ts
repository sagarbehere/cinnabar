import { afterEach, describe, expect, it } from 'vitest';
import { createProperty, renamePropertyKey } from '../../packages/core/src/operations/properties';
import { setPropertyValue } from '../../packages/core/src/operations/task-lists';
import { loadSchema, queryTasks } from '../../packages/core/src/query';
import { inTx } from '../../packages/core/src/tx';
import { setPropertyTx } from '../../packages/core/src/tasks';
import { storedRows, type TestCore, runOp } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-39] Two devices each make a property with one key (Q29, ADR 087 decision 2).

let sync: TwoReplicas;
afterEach(() => sync?.close());

const properties = async (t: TestCore) =>
  (await storedRows(t, 'property_def')).map((r) => [r.id, r.key, r.name, r.updated_by ?? null]).sort();

describe('two properties with one key, on two replicas', () => {
  it('[DATA-39] made offline on each device, repaired on each at once: both converge, every value kept', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const task = await mac.task({ title: 'Plan trip' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, createProperty, { key: 'priority', name: 'Priority', type: 'text' });
      await inTx(mac.ctx, async (tx) => setPropertyTx(tx, mac.ctx, await mac.schema(), task, 'priority', 'high'));
      await runOp(phone, createProperty, { key: 'priority', name: 'Priority', type: 'number' });
      await inTx(phone.ctx, async (tx) => setPropertyTx(tx, phone.ctx, await phone.schema(), task, 'priority', 3));
    });
    await sync.maintainAll();
    expect(await properties(phone)).toEqual(await properties(mac));
    expect((await properties(mac)).map(([, key]) => key).sort()).toEqual(['priority', 'priority_2']);
    for (const device of [mac, phone]) {
      const [row] = await queryTasks(device.ctx, await loadSchema(device.ctx), { ids: [task] });
      expect([row!.priority, row!.priority_2].sort()).toEqual([3, 'high'].sort());
    }
  });

  it('[DATA-39] a rename to a key races a creation of it: repaired on each device at once, both converge', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const prio = await runOp(mac, createProperty, { key: 'prio', name: 'Prio', type: 'text' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, renamePropertyKey, { id: prio, key: 'priority' });
      await runOp(phone, createProperty, { key: 'priority', name: 'Priority', type: 'number' });
    });
    await sync.maintainAll();
    expect(await properties(phone)).toEqual(await properties(mac));
    expect((await properties(mac)).map(([, key]) => key).sort()).toEqual(['priority', 'priority_2']);
  });
});

describe("a value set by the property's id while another device renames its key (R-127, ADR 125 decision 5)", () => {
  it('[PROP-06] [SYNC-02] the value lands on the property, which has the new key on both devices', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const zone = await runOp(mac, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    const task = await mac.task({ title: 'Survey the north' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(phone, renamePropertyKey, { id: zone, key: 'region' });
      await runOp(mac, setPropertyValue, { ids: [task], id: zone, value: 'north' });
    });
    for (const device of [mac, phone]) {
      const [row] = await queryTasks(device.ctx, await loadSchema(device.ctx), { ids: [task] });
      expect(row).toMatchObject({ region: 'north' });
    }
  });

  it('[PROP-06] picked before a rename that reached this device: the value lands on the property, under its new key (Q69)', async () => {
    const { mac, phone } = (sync = await twoReplicas());
    const zone = await runOp(mac, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    const task = await mac.task({ title: 'Survey the north' });
    await sync.settled();
    const picked = zone; // the picker holds the id
    await runOp(phone, renamePropertyKey, { id: zone, key: 'region' });
    await sync.settled(); // the rename arrives while the picker is open
    await runOp(mac, setPropertyValue, { ids: [task], id: picked, value: 'north' });
    await sync.settled();
    for (const device of [mac, phone]) {
      const [row] = await queryTasks(device.ctx, await loadSchema(device.ctx), { ids: [task] });
      expect(row).toMatchObject({ region: 'north' });
    }
  });
});
