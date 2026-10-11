import { afterEach, describe, expect, it } from 'vitest';
import { inTx } from '../../packages/core/src/tasks';
import { childTitles, storedRows, type TestCore } from '../../packages/core/src/testing';
import { createReplicas, type Replicas } from './harness';

// [TREE-05] ADR 081 (Q26): order keys under sync, on real Evolu replicas through a relay (ADR 049).

let sync: Replicas;
afterEach(() => sync?.close());

describe('order keys under sync', () => {
  it('[TREE-05] two devices adding at the end of one list offline get different keys, the same order on both, and an insert between them lands between', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const parent = await mac.task({ title: 'Trip' });
    await mac.task({ title: 'Flights', parentId: parent });
    await sync.settled();

    await sync.concurrently(async () => {
      await mac.task({ title: 'Hotel', parentId: parent });
      await phone.task({ title: 'Visa', parentId: parent });
    });
    const keys = (await storedRows(mac, 'task')).filter((r) => r.parent_id === parent).map((r) => r.order_key);
    expect(new Set(keys).size).toBe(3); // no twins
    const order = await childTitles(mac, parent);
    expect(await childTitles(phone, parent)).toEqual(order);
    expect(order[0]).toBe('Flights');

    const [, second, third] = order; // the two added offline, in drawn order
    const thirdId = (await storedRows(mac, 'task')).find((r) => r.title === third)?.id as string;
    await mac.task({ title: 'Insurance', parentId: parent, position: { before: thirdId } });
    await sync.settled();
    const after = await childTitles(phone, parent);
    expect(after).toEqual(['Flights', second, 'Insurance', third]);
    expect(after).toEqual(await childTitles(mac, parent));
  });

  it('[TREE-05] twins that already exist are re-keyed before an insert between them, and both devices agree', async () => {
    sync = await createReplicas(['mac-studio', 'iphone']);
    const mac = sync.devices['mac-studio'] as TestCore;
    const phone = sync.devices.iphone as TestCore;
    const a = await mac.task({ title: 'A' });
    const b = await mac.task({ title: 'B' });
    await inTx(mac.ctx, async (tx) => { // twins, as two devices without ADR 081's suffix made them
      await tx.update('task', a, { order_key: 'a5' });
      await tx.update('task', b, { order_key: 'a5' });
    });
    await sync.settled();
    const [first, later] = await childTitles(phone, null);
    const laterId = later === 'A' ? a : b;
    await phone.task({ title: 'between', position: { before: laterId } });
    await sync.settled();
    expect(await childTitles(mac, null)).toEqual([first, 'between', later]);
    expect(await childTitles(phone, null)).toEqual([first, 'between', later]);
  });
});
