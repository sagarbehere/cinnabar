import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { setRepeat } from '../../packages/core/src/operations/repeats';
import { completeTasks, deleteTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { readRecurrence } from '../../packages/core/src/recurrence';
import { writeRule } from '../../packages/core/src/repeat-rule';
import { runOp, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';
import { rowOn } from './recurring-helpers';

// [DATA-53] [DATA-59] ADR 204 decisions 6 and 7: setting a repeat (its rule, its count and the dates it moves, in one
// update) against another device's edits, on two replicas. Today is FIXTURE_TODAY, Sun 27 Sep 2026.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const set = (t: TestCore, phrase: string, ...ids: string[]) => runOp(t, setRepeat, { ids, phrase });
const ruleOn = async (t: TestCore, id: string) => {
  const r = readRecurrence((await rowOn(t, id))?.recurrence);
  return r === null || r === 'unreadable' ? r : writeRule(r.rule);
};
async function synced(values: Parameters<TestCore['task']>[0]): Promise<string> {
  const id = await sync.mac.task(values, { asLeft: true });
  await sync.settled();
  return id;
}
const same = async (id: string) => expect(await rowOn(sync.mac, id)).toEqual(await rowOn(sync.phone, id));

describe('setting a repeat on two replicas (ADR 204 decision 7)', () => {
  for (const setFirst of [true, false]) {
    it(`[DATA-59] [SYNC-06] set against a plain completion (${setFirst ? 'set first' : 'completed first'}): done, with the repeat and its moved dates`, async () => {
      sync = await twoReplicas();
      const id = await synced({ title: 'Water plants', do_date: '2026-10-03' });
      const setIt = () => set(sync.mac, 'every mon', id);
      const completeIt = () => runOp(sync.phone, completeTasks, { ids: [id] }); // the phone sees no repeat: a plain completion
      await sync.concurrently(async () => {
        await (setFirst ? setIt() : completeIt());
        await (setFirst ? completeIt() : setIt());
      });
      await same(id);
      expect(await rowOn(sync.mac, id)).toMatchObject({ status: 'done', do_date: '2026-10-05', repeat_done: 0 });
      expect(await ruleOn(sync.mac, id)).toBe('FREQ=WEEKLY;WKST=MO;BYDAY=MO');
    });
  }

  it('[DATA-59] [SYNC-06] two repeats set: the later rule and count, and each date group the later device’s', async () => {
    sync = await twoReplicas();
    const id = await synced({ title: 'Water plants', do_date: '2026-10-03' });
    await sync.concurrently(async () => {
      await runOp(sync.mac, setRepeat, { ids: [id], phrase: 'every mon' });
      await runOp(sync.phone, setRepeat, { ids: [id], phrase: 'every tue' });
    });
    await same(id);
    expect(await rowOn(sync.mac, id)).toMatchObject({ do_date: '2026-10-06' });
    expect(await ruleOn(sync.mac, id)).toBe('FREQ=WEEKLY;WKST=MO;BYDAY=TU');
  });

  it('[DATA-59] [SYNC-06] a repeat that moves a date against a later edit of that date: the edit’s date, the repeat’s rule', async () => {
    sync = await twoReplicas();
    const id = await synced({ title: 'Pay rent', due_date: '2026-10-03' });
    await sync.concurrently(async () => {
      await set(sync.mac, 'every mon', id); // the due date to Mon 5 Oct
      await runOp(sync.phone, updateTask, { id, patch: { due_date: '2026-10-08' } }); // a Thursday, which the rule doesn't allow
    });
    await same(id);
    expect(await rowOn(sync.mac, id)).toMatchObject({ due_date: '2026-10-08' });
    expect(await ruleOn(sync.mac, id)).toBe('FREQ=WEEKLY;WKST=MO;BYDAY=MO');
  });

  it('[DATA-59] [SYNC-06] a repeat that moves nothing, set later than an edit of a date elsewhere, leaves that edit (review F1 of ac2b45f)', async () => {
    sync = await twoReplicas();
    const id = await synced({ title: 'Water plants', do_date: '2026-09-28', due_date: '2026-10-02' }); // a Monday: nothing moves
    await sync.concurrently(async () => {
      await runOp(sync.phone, updateTask, { id, patch: { due_date: '2026-10-09', due_time: '09:00' } });
      await set(sync.mac, 'every mon', id); // later, but writes only the repeat and its count (Tx writes only what changed)
    });
    await same(id);
    expect(await rowOn(sync.mac, id)).toMatchObject({ do_date: '2026-09-28', due_date: '2026-10-09', due_time: '09:00' });
    expect(await ruleOn(sync.mac, id)).toBe('FREQ=WEEKLY;WKST=MO;BYDAY=MO');
  });

  it('[DATA-59] [SYNC-06] a repeat set on three tasks against one deleted: the others repeat, the deleted one is in the Trash with it', async () => {
    sync = await twoReplicas();
    const ids = [await synced({ title: 'A' }), await synced({ title: 'B' }), await synced({ title: 'C' })];
    await sync.concurrently(async () => {
      await set(sync.mac, 'every day', ...ids);
      await runOp(sync.phone, deleteTasks, { ids: [ids[1] as string] });
    });
    for (const id of ids) await same(id);
    expect(await Promise.all(ids.map((id) => ruleOn(sync.mac, id)))).toEqual(['FREQ=DAILY', 'FREQ=DAILY', 'FREQ=DAILY']);
    expect(lifecycleOf((await rowOn(sync.mac, ids[1] as string)) ?? {})).toBe('trash');
  });

  it('[DATA-59] [SYNC-06] a new rule keeping the count, set after a completion elsewhere: the count it read, so one occurrence more', async () => {
    sync = await twoReplicas();
    const id = await synced({ title: 'Course', do_date: FIXTURE_TODAY });
    await set(sync.mac, 'every day 5 times', id);
    await runOp(sync.mac, completeTasks, { ids: [id] });
    await sync.settled(); // 1 of 5 done, the next on Mon 28 Sep
    await sync.concurrently(async () => {
      await runOp(sync.phone, completeTasks, { ids: [id] }); // 2 of 5, to Tue 29 Sep
      await set(sync.mac, 'every 2 days 5 times', id); // the count kept as read: 1
    });
    await same(id);
    expect(await rowOn(sync.mac, id)).toMatchObject({ do_date: '2026-09-29', repeat_done: 1 });
    expect(await ruleOn(sync.mac, id)).toBe('FREQ=DAILY;INTERVAL=2;COUNT=5');
  });
});
