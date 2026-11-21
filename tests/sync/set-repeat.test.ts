import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { setRepeat } from '../../packages/core/src/operations/repeats';
import {
  completeTasks,
  createTask,
  deleteTasks,
  editTaskInRow,
  updateTask,
} from '../../packages/core/src/operations/tasks';
import { asChanged } from '../../packages/core/src/changed';
import { parseQuickEntry, quickTaskFields } from '../../packages/core/src/quick-entry';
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

/** [CMD-58] [CMD-60] [CMD-44] The ways a repeat is set: the picker's (`setRepeat`), and a row edit's, typed in the row (its one update). */
const SETTERS: Record<string, (t: TestCore, phrase: string, id: string) => Promise<unknown>> = {
  'the picker': (t, phrase, id) => set(t, phrase, id),
  'a row edit': (t, phrase, id) =>
    runOp(t, editTaskInRow, {
      id,
      edit: asChanged({
        values: parseQuickEntry(phrase, { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values,
      }),
    }),
};

describe('setting a repeat on two replicas (ADR 204 decision 7)', () => {
  for (const [how, setBy] of Object.entries(SETTERS))
    for (const setFirst of [true, false]) {
      it(`[DATA-59] [SYNC-06] [CMD-60] set by ${how} against a plain completion (${setFirst ? 'set first' : 'completed first'}): done, with the repeat and its moved dates`, async () => {
        sync = await twoReplicas();
        const id = await synced({ title: 'Water plants', do_date: '2026-10-03' });
        const setIt = () => setBy(sync.mac, 'every mon', id);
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

  for (const [how, setBy] of Object.entries(SETTERS))
    it(`[DATA-59] [SYNC-06] [CMD-60] a repeat set by ${how} that moves a date against a later edit of that date: the edit’s date, the repeat’s rule`, async () => {
      sync = await twoReplicas();
      const id = await synced({ title: 'Pay rent', due_date: '2026-10-03' });
      await sync.concurrently(async () => {
        await setBy(sync.mac, 'every mon', id); // the due date to Mon 5 Oct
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
    expect(await rowOn(sync.mac, id)).toMatchObject({
      do_date: '2026-09-28',
      due_date: '2026-10-09',
      due_time: '09:00',
    });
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
    expect(await Promise.all(ids.map((id) => ruleOn(sync.mac, id)))).toEqual([
      'FREQ=DAILY',
      'FREQ=DAILY',
      'FREQ=DAILY',
    ]);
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

// [CMD-60] [CMD-44] ADR 204 decisions 1, 9 and 19: a repeat typed in quick entry, set in the same write as the task's dates.
describe('a repeat typed in quick entry, on two replicas (§4 rule 10)', () => {
  const typed = (text: string) => parseQuickEntry(text, { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values;

  it('[CMD-60] [SYNC-06] a subtask made with a repeat from the due date it inherits, while the parent’s due date changes: its own, as planned', async () => {
    sync = await twoReplicas();
    const parent = await synced({ title: 'Taxes', due_date: '2026-10-09' }); // a Friday
    let child = '';
    await sync.concurrently(async () => {
      child = (
        await runOp(sync.mac, createTask, {
          title: 'Collect receipts',
          ...quickTaskFields(typed('every week')),
          parentId: parent,
        })
      ).id;
      await runOp(sync.phone, updateTask, { id: parent, patch: { due_date: '2026-10-16' } });
    });
    await same(child);
    await same(parent);
    expect(await rowOn(sync.mac, child)).toMatchObject({ due_date: '2026-10-09', repeat_done: 0 });
    expect(await ruleOn(sync.mac, child)).toBe('FREQ=WEEKLY;WKST=MO;BYDAY=FR');
    expect(await rowOn(sync.mac, parent)).toMatchObject({ due_date: '2026-10-16' });
  });
});
