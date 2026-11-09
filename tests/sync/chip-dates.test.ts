import { afterEach, describe, expect, it } from 'vitest';
import { builtinViewId } from '../../packages/core/src/ids';
import { maintenance } from '../../packages/core/src/maintenance';
import { viewsWithChipDates } from '../../packages/core/src/settings';
import { storedRows, writtenElsewhere, type TestCore } from '../../packages/core/src/testing';
import { getView, seedNewAccount } from '../../packages/core/src/views';
import { twoReplicas, type TwoReplicas } from './harness';

// [PROP-27] ADR 201 decision 2 on two replicas: a chosen list from an older build is given the dates once, wherever it arrives,
// and two devices doing it offline write the same list.

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** The Mac's built-in views (on the default chips, unmarked), synced; Today as an older build on the phone chose its chips. */
async function olderChosenToday(): Promise<string> {
  sync = await twoReplicas();
  await seedNewAccount(sync.mac.ctx);
  await sync.settled();
  const today = builtinViewId(sync.mac.ctx, 'today');
  await writtenElsewhere(sync.phone, [{ table: 'view', id: today, values: { chips: 'chosen', chip_props: JSON.stringify(['notes']) } }]); // a build before ADR 201
  return today;
}
const viewRow = async (t: TestCore, id: string) => (await storedRows(t, 'view', { id }))[0];

describe('the dates kept on chosen lists, on two replicas (ADR 201)', () => {
  it('[PROP-27] [SYNC-06] an older build’s chosen list is rewritten on the device it arrives at, once, and every device reads it with the dates', async () => {
    const today = await olderChosenToday();
    await sync.settled();
    expect((await maintenance(sync.mac.ctx)).chipDates).toEqual([today]); // arrived from the phone's older build
    await sync.settled();
    for (const device of [sync.mac, sync.phone]) {
      expect((await getView(device.ctx, today)).chip_props).toEqual(['notes', 'due_date', 'deadline']);
      expect([...(await viewsWithChipDates(device.ctx, [today]))]).toEqual([today]);
      expect((await maintenance(device.ctx)).chipDates).toEqual([]);
    }
  });

  it('[PROP-27] [SYNC-06] two devices rewriting the same list offline write the same list and the same mark, and nothing runs again', async () => {
    const today = await olderChosenToday();
    await sync.settled();
    sync.offline('iphone');
    for (const device of [sync.mac, sync.phone]) expect((await maintenance(device.ctx)).chipDates).toEqual([today]);
    sync.online('iphone');
    await sync.settled();
    expect(await viewRow(sync.mac, today)).toEqual(await viewRow(sync.phone, today));
    expect((await getView(sync.mac.ctx, today)).chip_props).toEqual(['notes', 'due_date', 'deadline']);
    for (const device of [sync.mac, sync.phone]) expect((await maintenance(device.ctx)).chipDates).toEqual([]);
  });
});
