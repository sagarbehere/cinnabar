import { afterEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import { builtinViewId } from '../../packages/core/src/ids';
import { maintenance } from '../../packages/core/src/maintenance';
import { updateView } from '../../packages/core/src/operations/views';
import { runOp, storedRows, writtenElsewhere, type TestCore } from '../../packages/core/src/testing';
import { getView, seedNewAccount } from '../../packages/core/src/views';
import { twoReplicas, type TwoReplicas } from './harness';

// [PROP-28] ADR 201 decision 2, as amended, on two replicas: an older build's chosen list reads with the dates on every device
// and is written only by a person's save, so no device writes the dates over an edit still on its way (review F1 of e39cbb6).

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** The Mac's built-in views, synced; Today as an older build chose its chips (no dates, no mark), synced. */
async function olderChosenToday(): Promise<string> {
  sync = await twoReplicas();
  await seedNewAccount(sync.mac.ctx);
  await sync.settled();
  const today = builtinViewId(sync.mac.ctx, 'today');
  await writtenElsewhere(sync.phone, [
    { table: 'view', id: today, values: { chips: 'chosen', chip_props: JSON.stringify(['notes']) } },
  ]);
  await sync.settled();
  return today;
}
const listOn = async (t: TestCore, id: string) => (await getView(t.ctx, id)).chip_props;
const rowsOn = async (t: TestCore) => [await storedRows(t, 'view'), await storedRows(t, 'setting')];

describe('the dates kept on chosen lists, on two replicas (ADR 201)', () => {
  it('[PROP-28] [SYNC-06] every device reads the older list with the dates, and the repairs write nothing anywhere', async () => {
    const today = await olderChosenToday();
    const before = await rowsOn(sync.mac);
    await sync.maintainAll();
    await sync.settled();
    for (const device of [sync.mac, sync.phone]) {
      expect(await listOn(device, today)).toEqual(['notes', 'due_date', 'deadline']);
      expect(await rowsOn(device)).toEqual(before);
    }
  });

  it('[PROP-28] [SYNC-06] a date removed on one device while the other is away and holds the old list stays removed on both', async () => {
    const today = await olderChosenToday();
    sync.offline('iphone');
    await runOp(sync.mac, updateView, { id: today, view: asChanged({ chip_props: ['notes', 'due_date'] }) }); // Deadline removed
    const phoneBefore = await rowsOn(sync.phone);
    await maintenance(sync.phone.ctx); // the phone, holding the old list without a mark, writes nothing
    expect(await rowsOn(sync.phone)).toEqual(phoneBefore);
    expect(await listOn(sync.phone, today)).toEqual(['notes', 'due_date', 'deadline']);
    sync.online('iphone');
    await sync.settled();
    await sync.maintainAll();
    await sync.settled();
    for (const device of [sync.mac, sync.phone]) expect(await listOn(device, today)).toEqual(['notes', 'due_date']);
  });
});
