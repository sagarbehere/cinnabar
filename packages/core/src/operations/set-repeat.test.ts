// [DATA-53] Setting a repeat (ADR 204 decisions 2–6): the anchor, its first occurrence, what moves, the count, refusals;
// [CMD-60] and on a new task (decision 9).
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createTestCore,
  repeatStored,
  runOp,
  storedRepeat,
  storedRows,
  writtenElsewhere,
  type TestCore,
} from '../testing';
import { builtinViewId } from '../ids';
import { parseQuickEntry, quickTaskFields } from '../quick-entry';
import { seedNewAccount } from '../views';
import { setRepeat } from './repeats';
import { completeTasks, createTask, deleteTasks, editTaskInRow } from './tasks';
import { asChanged } from '../changed';
import { ownValues } from '../own-values';
import { rowEditTakesRepeat } from '../recurrence';
import { getTask, type DecodedTask } from '../query';
import type { RowEdit } from '../row-edit';
import { previewNewTaskRepeat, previewRowEditRepeat } from '../typed-tasks';
import { previewDates } from '../typed-repeat';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
});

const stored = async (id: string): Promise<Row> => (await storedRows(t, 'task', { id }))[0] as Row;
const set = (phrase: string, ...ids: string[]) => runOp(t, setRepeat, { ids, phrase });
const complete = (...ids: string[]) => runOp(t, completeTasks, { ids, subtasks: 'only-this' });
const ruleOf = (id: string) => storedRepeat(t, id);

/** Types `text` into the entry row of the built-in view `view` (none: no view), under `parentId`, as Enter sends it; the new task's id. */
async function typed(text: string, o: { view?: string; parentId?: string } = {}): Promise<string> {
  const q = parseQuickEntry(text, { properties: [], today: FIXTURE_TODAY, weekStart: 1 });
  const viewId = o.view === undefined ? undefined : builtinViewId(t.ctx, o.view);
  return (
    await runOp(t, createTask, {
      title: q.title,
      ...quickTaskFields(q.values),
      viewId,
      ...(o.parentId ? { parentId: o.parentId } : {}),
    })
  ).id;
}

describe('setting a repeat', () => {
  it('[DATA-53] the anchor moves to the first day the rule allows, the other own dates with it; the repeat and a count of 0 written', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-03', due_date: '2026-10-10' }); // a Saturday
    expect(await set('every mon', id)).toEqual([
      { id, phrase: 'every Mon', outcome: 'set', anchor: 'do', date: '2026-10-05', moved: true, given: false },
    ]);
    expect(await stored(id)).toMatchObject({ do_date: '2026-10-05', due_date: '2026-10-12', repeat_done: 0 });
    expect(await ruleOf(id)).toEqual({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', from: 'schedule', anchor: 'do' });
  });

  it('[DATA-53] a date the rule allows stays; an interval counts from the first occurrence', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-05' });
    expect(await set('every mon', id)).toEqual([
      { id, phrase: 'every Mon', outcome: 'set', anchor: 'do', date: '2026-10-05', moved: false, given: false },
    ]);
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
    expect(await set('every month on the 1st', due)).toMatchObject([
      { anchor: 'due', date: '2026-10-01', moved: false, given: false },
    ]);
    const named = await t.task({ title: 'File taxes', do_date: '2026-10-03' });
    expect(await set('every month on the 1st from deadline', named)).toMatchObject([
      { anchor: 'deadline', date: '2026-10-01', moved: false, given: true },
    ]); // given, not moved: it had none
    expect(await stored(named)).toMatchObject({ do_date: '2026-10-03', deadline: '2026-10-01' }); // the do date stays: the anchor had none
  });

  it('[DATA-53] an inherited anchor is written as the task’s own, its whole group: date, time and zone', async () => {
    const parent = await t.task({ title: 'Trip', due_date: '2026-10-01', due_time: '09:30' });
    const child = await t.task({ title: 'Pack', parentId: parent });
    const before = await stored(parent);
    expect(await set('every day', child)).toMatchObject([{ anchor: 'due', date: '2026-10-01', moved: false }]);
    expect(await stored(child)).toMatchObject({
      due_date: '2026-10-01',
      due_time: '09:30',
      due_zone: before.due_zone,
      due_at: before.due_at,
    });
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
    expect([(await ruleOf(mon))?.rule, (await ruleOf(wed))?.rule]).toEqual([
      'FREQ=WEEKLY;WKST=MO;BYDAY=MO',
      'FREQ=WEEKLY;WKST=MO;BYDAY=WE',
    ]);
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
    await expect(set('every mon until 1 oct', open)).rejects.toThrow(
      '“every Mon until 1 Oct 2026” ends before its first date.',
    );
    const gone = await t.task({ title: 'Old' });
    await runOp(t, deleteTasks, { ids: [gone] });
    await expect(set('every mon', gone)).rejects.toThrow('That task doesn’t exist.');
  });
});

// [CMD-60] A new task made with a repeat (ADR 204 decision 9): `repeatPlan` over the values it will have (typed, the view's
// rules', inherited), the typed dates choosing the anchor first, written in its one insert. Its toast: `commands/inbox.test.ts`.
describe('a new task with a repeat', () => {
  it('[CMD-60] [DATA-53] no date: the do date gets the first occurrence on or after today; the repeat and a count of 0 in its insert', async () => {
    const id = await typed('Water plants every mon');
    expect(await stored(id)).toMatchObject({ title: 'Water plants', do_date: '2026-09-28', repeat_done: 0 });
    expect(await ruleOf(id)).toEqual({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', from: 'schedule', anchor: 'do' });
  });

  it('[CMD-60] a date typed is what it repeats from, and gives a bare `every week` its day', async () => {
    const id = await typed('Water plants fri every week');
    expect(await stored(id)).toMatchObject({ do_date: '2026-10-02' });
    expect(await ruleOf(id)).toMatchObject({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=FR', anchor: 'do' });
  });

  it('[CMD-60] [CMD-42] the dates typed choose the anchor before the view’s rules’ do: in Today, a typed due date repeats; Today’s do date stays', async () => {
    const id = await typed('Pay bills due fri every week', { view: 'today' });
    expect(await stored(id)).toMatchObject({ do_date: FIXTURE_TODAY, due_date: '2026-10-02' });
    expect(await ruleOf(id)).toMatchObject({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=FR', anchor: 'due' });
  });

  it('[CMD-60] [DROP-01] with no date typed, the date the view’s rules give repeats, moved to the first occurrence', async () => {
    const id = await typed('Water plants every mon', { view: 'today' });
    expect(await stored(id)).toMatchObject({ do_date: '2026-09-28' }); // Today's Sun 27 Sep, moved to Monday
    expect(await ruleOf(id)).toMatchObject({ anchor: 'do' });
  });

  it('[CMD-60] [DATA-46] a time at the end of the repeat is the time of the date it repeats, a fixed one in this device’s zone', async () => {
    const call = await typed('Call mum every mon 5pm');
    expect(await stored(call)).toMatchObject({ do_date: '2026-09-28', do_time: '17:00' });
    const rent = await typed('Pay rent every month on the 1st from due at 9:00');
    expect(await stored(rent)).toMatchObject({
      due_date: '2026-10-01',
      due_time: '09:00',
      due_zone: t.ctx.clock.timeZone,
    });
    expect((await stored(rent)).due_at).toEqual(expect.any(String));
  });

  it('[CMD-60] [DATA-53] a subtask repeats from the date it inherits, written as its own, whole', async () => {
    const parent = await t.task({ title: 'Taxes', due_date: '2026-10-09', due_time: '12:00' }); // a Friday
    const id = await typed('Collect receipts every week', { parentId: parent });
    expect(await stored(id)).toMatchObject({
      due_date: '2026-10-09',
      due_time: '12:00',
      due_zone: t.ctx.clock.timeZone,
    });
    expect(await ruleOf(id)).toMatchObject({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=FR', anchor: 'due' });
  });

  it('[CMD-60] [DATA-53] a phrase the write refuses refuses the step: no task is made', async () => {
    const before = (await storedRows(t, 'task')).length;
    await expect(typed('Water plants every mon until 1 sep 2026')).rejects.toThrow(
      '“every Mon until 1 Sep 2026” ends before its first date.',
    );
    expect((await storedRows(t, 'task')).length).toBe(before);
  });
});

// [CMD-60] [CMD-44] A row edit's repeat (ADR 204 decisions 1 and 19): set over the task's dates after the edit, in its one update.
describe('a row edit’s repeat', () => {
  const edit = (id: string, e: RowEdit) => runOp(t, editTaskInRow, { id, edit: asChanged(e) });
  const typedIn = (text: string) =>
    parseQuickEntry(text, { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values;

  it('[CMD-60] [CMD-44] a repeat typed sets it over the dates the edit gives, in the same step as them', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-03' });
    await edit(id, { values: typedIn('sat every mon') }); // the edit moves the do date to Sat 3 Oct, the repeat to Mon 5 Oct
    expect(await stored(id)).toMatchObject({ title: 'Water plants', do_date: '2026-10-05', repeat_done: 0 });
    expect(await ruleOf(id)).toMatchObject({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', anchor: 'do' });
  });

  it('[CMD-60] [CMD-44] the same repeat typed with a time sets only the time; its tint removed removes the repeat', async () => {
    const id = await t.task({ title: 'Call mum', do_date: '2026-09-28' });
    await set('every mon', id);
    await edit(id, { values: typedIn('every mon 5pm') });
    expect(await stored(id)).toMatchObject({ do_date: '2026-09-28', do_time: '17:00' });
    expect(await ruleOf(id)).toMatchObject({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO' });
    await edit(id, { clear: { fields: ['repeats'] } });
    expect(await stored(id)).toMatchObject({ recurrence: null, repeat_done: null, do_date: '2026-09-28' });
  });

  it('[CMD-60] [DATA-53] a phrase the write refuses refuses the edit: nothing is written', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-03' });
    await expect(
      edit(id, { title: 'Water the plants', values: typedIn('every mon until 1 sep 2026') }),
    ).rejects.toThrow('ends before its first date.');
    expect(await stored(id)).toMatchObject({ title: 'Water plants', do_date: '2026-10-03', recurrence: null });
  });

  it('[CMD-60] [DATA-53] a row edit typing a repeat on a task done meanwhile (completed elsewhere while the row was open) is refused: nothing written', async () => {
    const id = await t.task({ title: 'Course', do_date: '2026-09-21' });
    expect(rowEditTakesRepeat(await stored(id))).toBe(true);
    await complete(id);
    expect(rowEditTakesRepeat(await stored(id))).toBe(false); // the row editor's `noRepeat` reads the same rule (`rowOwn`)
    await expect(edit(id, { values: typedIn('every mon') })).rejects.toThrow(
      '“Course” is done: reopen it to repeat it.',
    );
    expect(await stored(id)).toMatchObject({ status: 'done', do_date: '2026-09-21', recurrence: null });
  });

  it('[CMD-60] [CMD-44] R-430: a date the edit removes reads as the one inherited, as *Repeat…* after the same edit reads it', async () => {
    const plan = async (viaRow: boolean) => {
      const parent = await t.task({ title: 'Taxes', due_date: '2026-10-05' }); // a Monday
      const id = await t.task({ title: 'Collect receipts', parentId: parent, due_date: '2026-10-02' });
      if (viaRow) await edit(id, { values: typedIn('every week'), clear: { fields: ['due_date'] } });
      else {
        await edit(id, { clear: { fields: ['due_date'] } });
        await set('every week', id);
      }
      return { row: await stored(id), rule: await ruleOf(id) };
    };
    const [row, picker] = [await plan(true), await plan(false)];
    expect(row.rule).toEqual(picker.rule);
    expect(row.rule).toMatchObject({ rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', anchor: 'due' });
    expect(row.row).toMatchObject({ due_date: picker.row.due_date });
    expect(row.row.due_date).toBe('2026-10-05');
  });

  it('[CMD-60] [UI-70] a task’s own values hold its repeat as quick entry writes it; a done task’s, none, and its row edit reads a repeat as title text', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-03' });
    await set('every mon', id);
    const own = async () => ownValues((await getTask(t.ctx, await t.schema(), id)) as DecodedTask, await t.schema());
    expect((await own()).repeat).toEqual({ phrase: 'every Mon', time: null });
    const done = await t.task({ title: 'Course', status: 'done', do_date: '2026-09-21' });
    await repeatStored(t, done, 'FREQ=WEEKLY;WKST=MO;BYDAY=MO');
    expect(
      ownValues((await getTask(t.ctx, await t.schema(), done)) as DecodedTask, await t.schema()).repeat,
    ).toBeUndefined();
    expect(
      parseQuickEntry('Water plants every mon', { properties: [], today: FIXTURE_TODAY, weekStart: 1, noRepeat: true })
        .values.repeat,
    ).toBeUndefined();
  });
});

// [UI-68] [UI-70] [CMD-60] The summary line's repeat: worked out by the plan the write follows, so it says what the write does.
describe('what a typed repeat will do, before Enter', () => {
  const values = (text: string) => parseQuickEntry(text, { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values;

  it('[UI-68] [CMD-60] a new task’s: the phrase as shown and the dates as the write sets them, in the view it is made in', async () => {
    const today = builtinViewId(t.ctx, 'today');
    const input = { title: 'Pay bills', ...quickTaskFields(values('due fri every week 9:00')), viewId: today };
    expect(await previewNewTaskRepeat(t.ctx, await t.schema(), input)).toEqual({
      ok: true,
      value: { phrase: 'every Fri from due', dates: { due_date: { date: '2026-10-02', time: '09:00' } } },
    });
    const id = (await runOp(t, createTask, input)).id;
    expect(await stored(id)).toMatchObject({ due_date: '2026-10-02', due_time: '09:00' });
    const moved = { title: 'Water plants', ...quickTaskFields(values('every mon')), viewId: today };
    expect(await previewNewTaskRepeat(t.ctx, await t.schema(), moved)).toEqual({
      ok: true,
      value: { phrase: 'every Mon', dates: { do_date: { date: '2026-09-28', time: null } } },
    });
    expect(await previewNewTaskRepeat(t.ctx, await t.schema(), { title: 'Plain' })).toBeNull();
  });

  it('[UI-68] [DATA-50] R-434: the dates are read as `tasks_v` reads a group: a fixed time whose instant is missing shows no time', () => {
    expect(
      previewDates({ due_date: '2026-10-02', due_time: '09:00', due_zone: 'Europe/London', due_at: null }),
    ).toEqual({ due_date: { date: '2026-10-02', time: null } });
    expect(previewDates({ do_date: '2026-10-02', do_time: '09:00' })).toEqual({
      do_date: { date: '2026-10-02', time: '09:00' },
    });
  });

  it('[UI-68] [CMD-60] a refusal: its words, as the write would refuse', async () => {
    const input = { title: 'Water plants', ...quickTaskFields(values('every mon until 1 sep 2026')) };
    expect(await previewNewTaskRepeat(t.ctx, await t.schema(), input)).toEqual({
      ok: false,
      problem: '“every Mon until 1 Sep 2026” ends before its first date.',
    });
  });

  it('[UI-70] [CMD-60] a row edit’s: over the task’s dates after the edit, as `editTaskInRow` writes them', async () => {
    const id = await t.task({ title: 'Water plants', do_date: '2026-10-03', due_date: '2026-10-10' });
    const e: RowEdit = { values: values('sat every mon') };
    const preview = await previewRowEditRepeat(t.ctx, await t.schema(), { id, edit: e });
    expect(preview).toEqual({
      ok: true,
      value: {
        phrase: 'every Mon',
        dates: { do_date: { date: '2026-10-05', time: null }, due_date: { date: '2026-10-12', time: null } },
      },
    });
    await runOp(t, editTaskInRow, { id, edit: asChanged(e) });
    expect(await stored(id)).toMatchObject({ do_date: '2026-10-05', due_date: '2026-10-12' });
    expect(await previewRowEditRepeat(t.ctx, await t.schema(), { id, edit: { title: 'Water the plants' } })).toBeNull();
  });
});
