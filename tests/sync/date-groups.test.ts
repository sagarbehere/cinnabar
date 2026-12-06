import { afterEach, describe, expect, it } from 'vitest';
import { instantFits } from '../../packages/core/src/clock';
import { ownGroupOf } from '../../packages/core/src/date-group';
import { maintenance } from '../../packages/core/src/maintenance';
import { updateTasksTx, type TaskPatch } from '../../packages/core/src/tasks';
import { readTask, storedRows, writtenElsewhere, type TestCore } from '../../packages/core/src/testing';
import { inTx } from '../../packages/core/src/tx';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-45] [DATA-46] [DATA-50] ADR 200: a date's group written whole on two replicas, so whichever write is later wins the
// whole group and every device reads a time that fits its date; an older build's date written alone reads as no time.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const update = (t: TestCore, id: string, patch: TaskPatch) =>
  inTx(t.ctx, (tx) => updateTasksTx(tx, t.ctx, [id], patch, []));
/** The stored due group on a device, as core reads it. */
const dueOn = async (t: TestCore, id: string) => {
  const [row] = await storedRows(t, 'task', { id });
  return { row: row!, read: ownGroupOf('due_date', row!) };
};

/** A task with a due date at 17:00 on the Mac, synced. */
async function timedTask(): Promise<string> {
  const id = await sync.mac.task(
    { title: 'Send invoice', due_date: '2026-11-09', due_time: '17:00' },
    { asLeft: true },
  );
  await sync.settled();
  return id;
}

describe('a date’s group on two replicas (ADR 200)', () => {
  it('[DATA-46] [SYNC-06] one device moves the date while the other sets a time: one device’s whole group wins, its instant fitting', async () => {
    sync = await twoReplicas();
    const id = await timedTask();
    await sync.concurrently(async () => {
      await update(sync.mac, id, { due_date: '2026-11-12' }); // the date alone: keeps 17:00
      await update(sync.phone, id, { due_time: '08:00' }); // the time alone: keeps 9 Nov
    });
    const [mac, phone] = [await dueOn(sync.mac, id), await dueOn(sync.phone, id)];
    expect(mac.row).toEqual(phone.row);
    expect([
      ['2026-11-12', '17:00'],
      ['2026-11-09', '08:00'],
    ]).toContainEqual([mac.read.date, mac.read.time]);
    expect(instantFits(String(mac.row.due_at), String(mac.row.due_date), String(mac.row.due_time))).toBe(true);
  });

  it('[DATA-47] [SYNC-06] one device moves the date while the other clears it: the group is cleared whole or moved whole', async () => {
    sync = await twoReplicas();
    const id = await timedTask();
    await sync.concurrently(async () => {
      await update(sync.mac, id, { due_date: '2026-11-12' });
      await update(sync.phone, id, { due_date: null });
    });
    const { row, read } = await dueOn(sync.mac, id);
    const cleared = { due_date: null, due_time: null, due_zone: null, due_at: null };
    if (row.due_date === null) expect(row).toMatchObject(cleared);
    else expect(read).toMatchObject({ date: '2026-11-12', time: '17:00' });
  });

  it('[DATA-50] [SYNC-06] an older build writes the date alone: every device reads no time, and no repair writes anything', async () => {
    sync = await twoReplicas();
    const id = await timedTask();
    await writtenElsewhere(sync.phone, [{ table: 'task', id, values: { due_date: '2026-11-10' } }]); // as a build before ADR 200 would write it
    await sync.settled();
    await sync.maintainAll();
    for (const device of [sync.mac, sync.phone]) {
      expect(await readTask(device, id)).toMatchObject({ due_date: '2026-11-10', due_time: null, due_at: null });
      const [row] = await storedRows(device, 'task', { id });
      expect(row).toMatchObject({ due_time: '17:00', due_zone: 'UTC', due_at: '2026-11-09T17:00:00.000Z' }); // kept, never "corrected" (decision 6)
    }
  });

  it('[DATA-50] [SYNC-06] an instant a device can’t read (a newer form, or damaged) survives every device’s repairs, read as no time on each', async () => {
    sync = await twoReplicas();
    const id = await timedTask();
    await writtenElsewhere(sync.phone, [{ table: 'task', id, values: { due_at: '2026-11-09T17:00:00Z' } }]); // not toISOString's form
    await sync.settled();
    await sync.maintainAll();
    for (const device of [sync.mac, sync.phone]) {
      expect(await readTask(device, id)).toMatchObject({ due_date: '2026-11-09', due_time: null, due_at: null });
      expect((await storedRows(device, 'task', { id }))[0]).toMatchObject({ due_at: '2026-11-09T17:00:00Z' }); // ADR 251
    }
  });

  it('[DATA-50] [SYNC-06] a repair of a missing instant races a time edit: one whole group wins, its instant fitting', async () => {
    sync = await twoReplicas();
    const id = await timedTask();
    sync.offline('iphone');
    await writtenElsewhere(sync.mac, [{ table: 'task', id, values: { due_at: null } }]); // as a device that didn't know the zone
    await update(sync.phone, id, { due_time: '08:00' });
    expect((await maintenance(sync.mac.ctx)).instants).toEqual([id]); // the Mac fills its instant in, whole, while the phone's edit is away
    sync.online('iphone');
    await sync.settled();
    await sync.maintainAll();
    const [mac, phone] = [await dueOn(sync.mac, id), await dueOn(sync.phone, id)];
    expect(mac.row).toEqual(phone.row);
    expect([
      ['2026-11-09', '17:00'],
      ['2026-11-09', '08:00'],
    ]).toContainEqual([mac.read.date, mac.read.time]); // one writer's whole group
    expect(instantFits(String(mac.row.due_at), String(mac.row.due_date), String(mac.row.due_time))).toBe(true);
  });

  it('[DATA-50] [SYNC-06] two devices whose zone rules disagree fill in the same missing instant an hour apart: one whole group wins, and no repair runs again', async () => {
    sync = await twoReplicas();
    const id = await timedTask();
    await writtenElsewhere(sync.mac, [{ table: 'task', id, values: { due_at: null } }]); // as a device that didn't know the zone
    await sync.settled();
    sync.offline('iphone');
    expect((await maintenance(sync.mac.ctx)).instants).toEqual([id]); // the Mac's rules
    // The phone's platform reads the zone's rules an hour differently (an older tzdata), and repairs the same group whole.
    const [phoneRow] = await storedRows(sync.phone, 'task', { id });
    const theirs = new Date(Date.parse(String((await dueOn(sync.mac, id)).row.due_at)) + 3_600_000).toISOString();
    await writtenElsewhere(sync.phone, [
      {
        table: 'task',
        id,
        values: {
          due_date: phoneRow!.due_date ?? null,
          due_time: phoneRow!.due_time ?? null,
          due_zone: phoneRow!.due_zone ?? null,
          due_at: theirs,
        },
      },
    ]);
    sync.online('iphone');
    await sync.settled();
    const [mac, phone] = [await dueOn(sync.mac, id), await dueOn(sync.phone, id)];
    expect(mac.row).toEqual(phone.row);
    expect(mac.read).toMatchObject({ date: '2026-11-09', time: '17:00' }); // one whole group, its instant fitting
    for (const device of [sync.mac, sync.phone]) expect((await maintenance(device.ctx)).instants).toEqual([]); // a readable instant is never corrected
  });
});
