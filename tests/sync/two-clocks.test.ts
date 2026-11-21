import { afterEach, describe, expect, it } from 'vitest';
import { zonedInstant } from '../../packages/core/src/clock';
import { doneCopyId } from '../../packages/core/src/ids';
import { updateTask } from '../../packages/core/src/operations/tasks';
import { readTask, repeatStored, runOp } from '../../packages/core/src/testing';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { clockOn, twoReplicas, type TwoReplicas } from './harness';
import { complete, copiesOn, daily, rowOn } from './recurring-helpers';

// [DATA-46] [DATA-48] [DATA-57] [SYNC-06] ADR 200 decisions 2 and 28 with each device on its own clock (R-448 of the
// 2026-11-13 review): the outcomes that depend on a device's day or zone, raced as the devices would.

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('two devices on different days or in different zones (R-448)', () => {
  it('[DATA-57] [SYNC-06] decision 28: both complete the same occurrence on different days: one copy; the later device’s dates and count win, its "on or after today" giving another date', async () => {
    sync = await twoReplicas({ macClock: clockOn(FIXTURE_TODAY), phoneClock: clockOn('2026-09-29') });
    const id = await daily(sync); // daily from Sun 27 Sep
    await sync.concurrently(async () => {
      await complete(sync.mac, id); // on the 27th: the next is the 28th
      await complete(sync.phone, id); // offline until the 29th, later: on or after its today, the 29th
    });
    expect(await rowOn(sync.mac, id)).toEqual(await rowOn(sync.phone, id));
    expect(await readTask(sync.mac, id)).toMatchObject({ status: 'open', do_date: '2026-09-29', repeat_done: 2 }); // the phone's: the 27th done and the 28th passed over (`seriesState`'s count)
    const copy = doneCopyId(sync.mac.ctx, id, FIXTURE_TODAY); // the same occurrence completed twice: one copy
    for (const t of [sync.mac, sync.phone]) expect((await copiesOn(t, id)).map((c) => c.id)).toEqual([copy]);
  });

  it('[DATA-46] [DATA-48] [SYNC-06] decision 2: a fixed time set on the Mac in Berlin, its date moved on a phone in Kolkata: the time and its zone stay Berlin’s, the instant follows the date, on both', async () => {
    sync = await twoReplicas({
      macClock: clockOn(FIXTURE_TODAY, 'Europe/Berlin'),
      phoneClock: clockOn(FIXTURE_TODAY, 'Asia/Kolkata'),
    });
    const id = await sync.mac.task({ title: 'Call the bank' });
    await runOp(sync.mac, updateTask, { id, patch: { due_date: '2026-11-09', due_time: '17:00' } });
    await sync.settled();
    await runOp(sync.phone, updateTask, { id, patch: { due_date: '2026-11-12' } });
    await sync.settled();
    expect(await rowOn(sync.mac, id)).toEqual(await rowOn(sync.phone, id));
    expect(await readTask(sync.mac, id)).toMatchObject({
      due_date: '2026-11-12',
      due_time: '17:00',
      due_zone: 'Europe/Berlin',
      due_at: zonedInstant('2026-11-12', '17:00', 'Europe/Berlin'),
    });
  });

  it('[DATA-46] [SYNC-06] decision 2: a time set on the phone in Kolkata to a date the Mac set in Berlin is fixed in Kolkata, whichever device reads it', async () => {
    sync = await twoReplicas({
      macClock: clockOn(FIXTURE_TODAY, 'Europe/Berlin'),
      phoneClock: clockOn(FIXTURE_TODAY, 'Asia/Kolkata'),
    });
    const id = await sync.mac.task({ title: 'Call the bank' });
    await runOp(sync.mac, updateTask, { id, patch: { due_date: '2026-11-09' } });
    await sync.settled();
    await runOp(sync.phone, updateTask, { id, patch: { due_time: '08:00' } });
    await sync.settled();
    expect(await rowOn(sync.mac, id)).toEqual(await rowOn(sync.phone, id));
    expect(await readTask(sync.mac, id)).toMatchObject({
      due_date: '2026-11-09',
      due_time: '08:00',
      due_zone: 'Asia/Kolkata',
      due_at: zonedInstant('2026-11-09', '08:00', 'Asia/Kolkata'),
    });
  });

  it('[DATA-46] [DATA-57] [SYNC-06] decision 2: a fixed time set in Berlin, completed on a phone in Kolkata (its instant on the 28th there): the next occurrence keeps Berlin’s time and zone, the copy the occurrence’s, on both', async () => {
    sync = await twoReplicas({
      macClock: clockOn(FIXTURE_TODAY, 'Europe/Berlin'),
      phoneClock: clockOn(FIXTURE_TODAY, 'Asia/Kolkata'),
    });
    const id = await sync.mac.task({ title: 'Call the bank' }, { asLeft: true });
    await runOp(sync.mac, updateTask, { id, patch: { due_date: FIXTURE_TODAY, due_time: '23:30' } }); // 03:00 on the 28th in Kolkata, though the phone's today there is the 27th
    await repeatStored(sync.mac, id, 'FREQ=DAILY', { anchor: 'due' });
    await sync.settled();
    await complete(sync.phone, id);
    await sync.settled();
    expect(await rowOn(sync.mac, id)).toEqual(await rowOn(sync.phone, id));
    expect(await readTask(sync.mac, id)).toMatchObject({
      status: 'open',
      due_date: '2026-09-28',
      due_time: '23:30',
      due_zone: 'Europe/Berlin',
      due_at: zonedInstant('2026-09-28', '23:30', 'Europe/Berlin'),
    });
    const copy = doneCopyId(sync.mac.ctx, id, FIXTURE_TODAY);
    expect(await readTask(sync.mac, copy)).toMatchObject({
      status: 'done',
      due_date: FIXTURE_TODAY,
      due_time: '23:30',
      due_zone: 'Europe/Berlin',
      due_at: zonedInstant(FIXTURE_TODAY, '23:30', 'Europe/Berlin'),
    });
  });
});
