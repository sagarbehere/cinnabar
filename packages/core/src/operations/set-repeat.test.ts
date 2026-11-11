// [DATA-53] Setting a repeat (ADR 204 decisions 2–6): the anchor, its first occurrence, what moves, the count, refusals.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { readRecurrence } from '../recurrence';
import { writeRule } from '../repeat-rule';
import { createTestCore, repeatStored, runOp, storedRows, writtenElsewhere, type TestCore } from '../testing';
import { seedNewAccount } from '../views';
import { setRepeat } from './repeats';
import { completeTasks, deleteTasks } from './tasks';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
});

const stored = async (id: string): Promise<Row> => (await storedRows(t, 'task', { id }))[0] as Row;
const set = (phrase: string, ...ids: string[]) => runOp(t, setRepeat, { ids, phrase });
const complete = (...ids: string[]) => runOp(t, completeTasks, { ids, subtasks: 'only-this' });
const ruleOf = async (id: string) => {
  const r = readRecurrence((await stored(id)).recurrence);
  return r === null || r === 'unreadable' ? undefined : { rule: writeRule(r.rule), from: r.from, anchor: r.anchor };
};

describe('setting a repeat', () => {
  it('[DATA-53] the anchor moves to the first day the rule allows, the other own dates with it; the repeat and a count of 0 written', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-03', due_date: '2026-10-10' }); // a Saturday
    expect(await set('every mon', id)).toEqual([{ id, phrase: 'every Mon', outcome: 'set', anchor: 'do', date: '2026-10-05', moved: true }]);
    expect(await stored(id)).toMatchObject({ do_date: '2026-10-05', due_date: '2026-10-12', repeat_done: 0 });
    expect(await ruleOf(id)).toEqual({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', from: 'schedule', anchor: 'do' });
  });

  it('[DATA-53] a date the rule allows stays; an interval counts from the first occurrence', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-05' });
    expect(await set('every mon', id)).toEqual([{ id, phrase: 'every Mon', outcome: 'set', anchor: 'do', date: '2026-10-05', moved: false }]);
    const other = await t.task({ title: 'Review', do_date: '2026-10-03' });
    expect(await set('every 2 weeks on tue', other)).toMatchObject([{ date: '2026-10-06' }]); // then 20 Oct, not 13 Oct
    await complete(other);
    expect(await stored(other)).toMatchObject({ do_date: '2026-10-20' });
  });

  it('[DATA-53] no date: the first occurrence on or after today; an overdue task that didn’t repeat, from today too; after done, from its date', async () => {
    const none = await t.task({ title: 'Water plants' });
    expect(await set('every mon', none)).toMatchObject([{ anchor: 'do', date: '2026-09-28' }]);
    const late = await t.task({ title: 'Pay rent', do_date: '2026-09-20' });
    expect(await set('every mon', late)).toMatchObject([{ date: '2026-09-28' }]);
    const afterDone = await t.task({ title: 'Haircut', do_date: '2026-09-20' });
    expect(await set('every mon after done', afterDone)).toMatchObject([{ date: '2026-09-21' }]);
  });

  it('[DATA-53] changing a repeat keeps an overdue date overdue', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-09-20' });
    await repeatStored(t, id, 'FREQ=WEEKLY;WKST=MO;BYDAY=SU');
    expect(await set('every mon', id)).toMatchObject([{ date: '2026-09-21' }]);
  });

  it('[DATA-53] the anchor: the date named, else the first own date, else an inherited one; a named date missing gets the first occurrence', async () => {
    const due = await t.task({ title: 'Pay rent', due_date: '2026-10-01' });
    expect(await set('every month on the 1st', due)).toMatchObject([{ anchor: 'due', date: '2026-10-01', moved: false }]);
    const named = await t.task({ title: 'File taxes', do_date: '2026-10-03' });
    expect(await set('every month on the 1st from deadline', named)).toMatchObject([{ anchor: 'deadline', date: '2026-10-01', moved: false }]); // set, not moved: it had none
    expect(await stored(named)).toMatchObject({ do_date: '2026-10-03', deadline: '2026-10-01' }); // the do date stays: the anchor had none
  });

  it('[DATA-53] an inherited anchor is written as the task’s own, its whole group: date, time and zone', async () => {
    const parent = await t.task({ title: 'Trip', due_date: '2026-10-01', due_time: '09:30' });
    const child = await t.task({ title: 'Pack', parentId: parent });
    const before = await stored(parent);
    expect(await set('every day', child)).toMatchObject([{ anchor: 'due', date: '2026-10-01', moved: false }]);
    expect(await stored(child)).toMatchObject({ due_date: '2026-10-01', due_time: '09:30', due_zone: before.due_zone, due_at: before.due_at });
  });

  it('[DATA-53] a time whose instant is missing (the repair’s case) is kept when its date moves', async () => {
    const id = await t.task({ title: 'Standup', due_date: '2026-10-03' });
    await writtenElsewhere(t, 'task', id, { due_time: '09:30', due_zone: 'Europe/Stockholm', due_at: null });
    await set('every mon', id);
    expect(await stored(id)).toMatchObject({ due_date: '2026-10-05', due_time: '09:30', due_zone: 'Europe/Stockholm' });
  });

  it('[DATA-53] read for each task: a bare “every week” takes each anchor’s own weekday; “every month from due” the due date’s day', async () => {
    const mon = await t.task({ title: 'A', do_date: '2026-09-28' });
    const wed = await t.task({ title: 'B', do_date: '2026-09-30' });
    await set('every week', mon, wed);
    expect([(await ruleOf(mon))?.rule, (await ruleOf(wed))?.rule]).toEqual(['FREQ=WEEKLY;WKST=MO;BYDAY=MO', 'FREQ=WEEKLY;WKST=MO;BYDAY=WE']);
    const both = await t.task({ title: 'C', do_date: '2026-10-03', due_date: '2026-10-20' });
    await set('every month from due', both);
    expect(await ruleOf(both)).toEqual({ rule: 'FREQ=MONTHLY;BYMONTHDAY=20', from: 'schedule', anchor: 'due' });
    expect(await stored(both)).toMatchObject({ do_date: '2026-10-03', due_date: '2026-10-20' });
  });

  it('[DATA-53] its subtasks’ own dates stay as they are', async () => {
    const parent = await t.task({ title: 'Weekly review', do_date: '2026-10-03' });
    const sub = await t.task({ title: 'Inbox zero', parentId: parent, do_date: '2026-10-03' });
    await set('every mon', parent);
    expect(await stored(sub)).toMatchObject({ do_date: '2026-10-03', recurrence: null });
  });

  it('[DATA-53] the same repeat again writes nothing; a new rule keeps the count when its COUNT is the same, else 0', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await set('every day 5 times', id);
    await complete(id);
    expect(await stored(id)).toMatchObject({ repeat_done: 1 });
    const before = await stored(id);
    expect(await set('every day 5 times', id)).toEqual([{ id, phrase: 'every day 5 times', outcome: 'same' }]);
    expect(await stored(id)).toEqual(before); // not written
    await set('every 2 days 5 times', id);
    expect(await stored(id)).toMatchObject({ repeat_done: 1 });
    await set('every 2 days 3 times', id);
    expect(await stored(id)).toMatchObject({ repeat_done: 0 });
  });

  it('[DATA-53] the step is refused, naming the first task, before anything is written', async () => {
    const open = await t.task({ title: 'Water plants', do_date: '2026-10-05' });
    const done = await t.task({ title: 'Pay rent' });
    await complete(done);
    await expect(set('every mon', open, done)).rejects.toThrow('“Pay rent” is done: reopen it to repeat it.');
    expect(await stored(open)).toMatchObject({ recurrence: null });
    const other = await t.task({ title: 'File taxes' });
    await complete(other);
    await expect(set('every mon', other, done)).rejects.toThrow('“File taxes” is done'); // the first asked (review F3 of ac2b45f)
    await expect(set('every blue moon', open)).rejects.toThrow('Not a repeat: try “every mon” or Custom…');
    await expect(set('every mon until 1 oct', open)).rejects.toThrow('“every Mon until 1 Oct 2026” ends before its first date.');
    const gone = await t.task({ title: 'Old' });
    await runOp(t, deleteTasks, { ids: [gone] });
    await expect(set('every mon', gone)).rejects.toThrow('That task doesn’t exist.');
  });
});
