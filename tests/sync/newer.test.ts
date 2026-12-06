import { afterEach, describe, expect, it } from 'vitest';
import { accountIsNewer } from '../../packages/core/src/agent/gate';
import { replicas, type Replicas } from './harness';

// ADR 250 decision 11 (a): a device of an older version, on real Evolu replicas through a relay, knows the account
// holds newer data once a newer device's change of a column or table it doesn't know arrives.

let sync: Replicas;
afterEach(() => sync?.close());

describe('newer data under sync', () => {
  it('a newer device’s column and table arrive set aside, and the older device says the account is newer', async () => {
    sync = await replicas(['older', 'newer'], {
      newer: { newer: { task: { flavour: 'text' }, flavours: { name: 'text' } } },
    });
    const [older, newer] = [sync.devices.older!, sync.devices.newer!];
    const task = await older.task({ title: 'Plan trip' });
    await sync.settled();
    expect(await accountIsNewer(older.ctx)).toEqual([]);
    await sync.newerWrite('newer', 'task', { id: task, flavour: 'mint' });
    await sync.newerWrite('newer', 'flavours', { id: newer.storage.createId(), name: 'mint' });
    await sync.settled();
    expect(await accountIsNewer(older.ctx)).toEqual(expect.arrayContaining(['flavours.name', 'task.flavour']));
  });
});
