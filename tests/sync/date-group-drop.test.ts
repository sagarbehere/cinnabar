import { afterEach, describe, expect, it } from 'vitest';
import { addDays, type IsoDate } from '../../packages/filter/src/index';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { groupDropOf, intoGroup, writeGroupValue } from '../../packages/core/src/group-drop';
import { updateTasks } from '../../packages/core/src/operations/tasks';
import { inTx } from '../../packages/core/src/tx';
import type { TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';
import { complete, daily, rowOn } from './recurring-helpers';

// [SYNC-06] [TREE-06] §4 rule 10, ADR 266: a drop into a date group writes the grouped field's date group as the `D` picker
// does (every column of it together, [DATA-46]); against another device's edits both devices end the same, the later
// write winning the whole group, never one device's date with the other's time.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const day = (n: number): IsoDate => addDays(FIXTURE_TODAY, n);
const upcoming = { group_by: { by: 'field', field: 'do_date' } };

/** Drops `id` into the do date group of `d` on `t`, as `task.dropOnGroup` does: the day alone, its parent kept. */
async function dropInto(t: TestCore, id: string, d: IsoDate): Promise<void> {
  const into = groupDropOf(await t.schema(), upcoming, d, 'UTC')!;
  await inTx(t.ctx, async (tx) => {
    const set = await intoGroup(t.ctx, into, [id], { block: [], parent: null });
    if (set.length) await writeGroupValue(tx, t.ctx, into, set);
  });
}

const dateGroup = async (t: TestCore, id: string) => {
  const r = await rowOn(t, id);
  return [r?.do_date, r?.do_time];
};
const same = async (id: string) => {
  const onMac = await dateGroup(sync.mac, id);
  expect(await dateGroup(sync.phone, id)).toEqual(onMac);
  return onMac;
};
const edit = (t: TestCore, id: string, patch: Parameters<typeof updateTasks>[3]['patch']) =>
  inTx(t.ctx, async (tx) => void (await updateTasks(tx, t.ctx, await t.schema(), { ids: [id], patch })));

describe('a drop into a date group on two devices (ADR 266)', () => {
  it('[SYNC-06] [TREE-06] dropped into a day on one device while the other renames it: both kept', async () => {
    sync = await twoReplicas();
    const id = await sync.mac.task({ title: 'Invoice', do_date: day(3), inbox: false });
    await sync.settled();
    await sync.concurrently(async () => {
      await dropInto(sync.mac, id, day(2));
      await edit(sync.phone, id, { title: 'Send invoice' });
    });
    expect(await same(id)).toEqual([day(2), null]);
    expect((await rowOn(sync.phone, id))?.title).toBe('Send invoice');
  });

  it('[SYNC-06] [DATA-46] dropped into a day while the other device sets its time: the later write’s whole group, never a mix', async () => {
    sync = await twoReplicas();
    const id = await sync.mac.task({ title: 'Call', do_date: day(3), do_time: '10:00', inbox: false });
    await sync.settled();
    await sync.concurrently(async () => {
      await dropInto(sync.mac, id, day(2));
      await edit(sync.phone, id, { do_date: day(4), do_time: '15:00' });
    });
    expect([
      [day(2), '10:00'],
      [day(4), '15:00'],
    ]).toContainEqual(await same(id));
  });

  it('[SYNC-06] [TREE-06] dropped into different days on the two devices at once: one day on both', async () => {
    sync = await twoReplicas();
    const id = await sync.mac.task({ title: 'Plan', do_date: day(3), inbox: false });
    await sync.settled();
    await sync.concurrently(async () => {
      await dropInto(sync.mac, id, day(1));
      await dropInto(sync.phone, id, day(5));
    });
    expect([day(1), day(5)]).toContain((await same(id))[0]);
  });

  it('[SYNC-06] [DATA-59] a series dropped into a day on one device while the other completes it: one date on both, a whole group', async () => {
    sync = await twoReplicas();
    const id = await daily(sync, { do_time: '08:00' });
    await sync.concurrently(async () => {
      await dropInto(sync.mac, id, day(3));
      await complete(sync.phone, id);
    });
    const [date, time] = await same(id);
    expect([day(1), day(3)]).toContain(date); // completion moves it to tomorrow, the drop to day(3): the later wins
    expect(time).toBe('08:00');
  });
});
