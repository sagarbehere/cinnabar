import { addDays, formatDayDate, parseFilter } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_WORKDAYS } from './repeat-rule';
import { completeTasks, deleteTasks } from './operations/tasks';
import { setRepeat } from './operations/repeats';
import { queryTasks } from './query';
import { bulkRepeatRow, occurrenceSeries, repeatRow, repeatShown } from './repeat-shown';
import { selectionSummary } from './selection-summary';
import { createTestCore, doneCopyStored, repeatStored, runOp, writtenElsewhere, type TestCore } from './testing';
import { seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, a Sunday
  await seedNewAccount(t.ctx);
});

const rows = async (text?: string) => {
  const schema = await t.schema();
  const r = text === undefined ? undefined : parseFilter(text, schema.filter);
  if (r && !r.ok) throw new Error(r.error.message);
  return queryTasks(t.ctx, schema, r ? { filter: r.filter } : {});
};
const titles = async (text: string) => (await rows(text)).map((r) => r.title).sort();
const shownOf = async (title: string) => {
  const row = (await rows()).find((r) => r.title === title);
  return row && repeatShown(row, DEFAULT_WORKDAYS);
};

describe('a repeat as shown', () => {
  it('[FILT-24] `repeats` is yes for a task with a repeat, read or not, and no for a done occurrence; `!repeats` the rest', async () => {
    const water = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await runOp(t, setRepeat, { ids: [water], phrase: 'every sun' });
    const odd = await t.task({ title: 'Old import' });
    await repeatStored(t, odd, 'FREQ=FORTNIGHTLY'); // another version's rule: can't be read, still a repeat
    await t.task({ title: 'Buy milk' });
    await runOp(t, completeTasks, { ids: [water], subtasks: 'only-this' }); // its done occurrence: a copy without a repeat
    expect(await titles('repeats')).toEqual(['Old import', 'Water plants']);
    expect(await titles('!repeats')).toEqual(['Buy milk', 'Water plants']); // the done occurrence
    expect((await rows('repeats')).map((r) => r.repeats)).toEqual([true, true]); // decoded as a yes/no
    expect((await rows('!repeats')).map((r) => r.repeats)).toEqual([false, false]);
  });

  it('[UI-103] ↻ says the repeat, that it can’t be read, or that the row is a done occurrence; nothing on another task', async () => {
    const water = await t.task({ title: 'Water plants', do_date: addDays(FIXTURE_TODAY, 1) });
    await runOp(t, setRepeat, { ids: [water], phrase: 'every mon and wed' });
    expect(await shownOf('Water plants')).toEqual({ kind: 'repeats', label: 'Repeats every Mon and Wed' });
    const rent = await t.task({ title: 'Pay rent', due_date: addDays(FIXTURE_TODAY, 4) });
    await runOp(t, setRepeat, { ids: [rent], phrase: 'every month from due' });
    expect(await shownOf('Pay rent')).toEqual({ kind: 'repeats', label: 'Repeats every month on the 1st from due' });
    const odd = await t.task({ title: 'Old import' });
    await repeatStored(t, odd, 'FREQ=FORTNIGHTLY');
    expect(await shownOf('Old import')).toEqual({ kind: 'unreadable', label: 'Repeat can’t be read' });
    await t.task({ title: 'Buy milk' });
    expect(await shownOf('Buy milk')).toBeNull();
    await runOp(t, completeTasks, { ids: [water], subtasks: 'only-this' });
    const done = (await rows('done')).find((r) => r.title === 'Water plants');
    expect(done && repeatShown(done, DEFAULT_WORKDAYS)).toEqual({
      kind: 'occurrence',
      label: 'Done occurrence of a repeating task',
    });
  });

  it('[UI-103] a subtask’s done copy and a reopened occurrence show no ↻', async () => {
    const series = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    const step = await t.task({ title: 'Repot', parentId: series });
    await repeatStored(t, series, 'FREQ=WEEKLY;WKST=MO;BYDAY=SU');
    const week = addDays(FIXTURE_TODAY, -7);
    const copy = await doneCopyStored(t, series, week);
    const stepCopy = await doneCopyStored(t, series, week, { sub: step, parent: copy }); // a subtask's copy, titled as the subtask
    const shownOfId = async (id: string) =>
      repeatShown(
        (await rows()).find((r) => r.id === id)!,
        DEFAULT_WORKDAYS,
      );
    expect(await shownOfId(stepCopy)).toBeNull();
    await writtenElsewhere(t, 'task', copy, { status: 'open', completed_at: null }); // the occurrence open again ([DATA-60])
    expect(await shownOfId(copy)).toBeNull();
    expect(await shownOfId(series)).toMatchObject({ kind: 'repeats' }); // the series itself still shows it
  });

  it('[UI-103] the pane’s Repeat row: none, the repeat and its next, the last, inert, unreadable, done, and a done occurrence', async () => {
    const live = new Map<string, string>();
    const rowOf = async (title: string, filter?: string) => {
      const all = await rows(filter);
      for (const r of all) live.set(r.id, r.title);
      const r = all.find((x) => x.title === title);
      if (!r) throw new Error(title);
      return repeatRow(r, {
        clock: t.ctx.clock,
        seriesTitle: (id) => live.get(id),
        picks: r.status !== 'done',
        workdays: DEFAULT_WORKDAYS,
      }); // as the registry offers Repeat… ([CMD-58])
    };
    const blank = { empty: false, note: null, picks: true, unreadable: false, series: null };
    const water = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    expect(await rowOf('Water plants')).toEqual({ ...blank, text: 'Add repeat', empty: true });
    await runOp(t, setRepeat, { ids: [water], phrase: 'every sun' });
    expect(await rowOf('Water plants')).toEqual({
      ...blank,
      text: 'Every Sun',
      note: `Next after this: ${formatDayDate(addDays(FIXTURE_TODAY, 7), FIXTURE_TODAY)}`,
    });
    const course = await t.task({ title: 'Course', do_date: FIXTURE_TODAY });
    await runOp(t, setRepeat, { ids: [course], phrase: 'every sun 1 times' });
    expect(await rowOf('Course')).toMatchObject({ text: 'Every Sun 1 time', note: 'This is the last one' });
    const rent = await t.task({ title: 'Pay rent', due_date: addDays(FIXTURE_TODAY, 4) });
    await runOp(t, setRepeat, { ids: [rent], phrase: 'every month from due' });
    await writtenElsewhere(t, 'task', rent, { due_date: null }); // its anchor's own date gone
    expect(await rowOf('Pay rent')).toMatchObject({
      text: 'Every month on the 1st from due',
      note: 'Set a due date of its own to repeat',
    });
    const odd = await t.task({ title: 'Old import' });
    await repeatStored(t, odd, 'FREQ=FORTNIGHTLY');
    expect(await rowOf('Old import')).toEqual({ ...blank, text: 'This repeat can’t be read', unreadable: true });
    await runOp(t, completeTasks, { ids: [course], subtasks: 'only-this' }); // its last: completed as a plain task, the repeat kept
    expect(await rowOf('Course', 'done')).toMatchObject({ text: 'Every Sun 1 time', note: 'Ended', picks: false });
    const stopped = await t.task({ title: 'Stopped', do_date: FIXTURE_TODAY });
    await runOp(t, setRepeat, { ids: [stopped], phrase: 'every sun' });
    await writtenElsewhere(t, 'task', stopped, { status: 'done' }); // done on a device that didn't advance it: it would move on, reopened
    expect(await rowOf('Stopped', 'done')).toMatchObject({
      text: 'Every Sun',
      note: 'Done · repeats again if reopened',
      picks: false,
    });
    await t.task({ title: 'Filed', status: 'done' });
    expect(await rowOf('Filed', 'done')).toEqual({ ...blank, text: 'None', empty: true, picks: false }); // no picker: Repeat… isn't offered
    await runOp(t, completeTasks, { ids: [water], subtasks: 'only-this' });
    expect(await rowOf('Water plants', 'done')).toEqual({
      ...blank,
      text: 'Done occurrence of “Water plants”',
      picks: false,
      series: water,
    });
    await runOp(t, deleteTasks, { ids: [water] });
    live.clear();
    expect(await rowOf('Water plants', 'done')).toEqual({
      ...blank,
      text: 'Done occurrence of a repeating task',
      picks: false,
    });
  });

  it('[UI-103] a done occurrence that took a repeat of its own (D133) shows that repeat, not its series', () => {
    const copy = { status: 'done', repeat_of: 'series', copy_of: null };
    expect(occurrenceSeries(copy)).toBe('series');
    expect(occurrenceSeries({ ...copy, recurrence: '{"v":2}' })).toBeUndefined();
    expect(occurrenceSeries({ ...copy, status: 'open' })).toBeUndefined();
    expect(occurrenceSeries({ ...copy, copy_of: 'a-subtask' })).toBeUndefined();
  });

  it('[UI-51] the several-tasks pane’s row: the shared repeat, None or Mixed; the picker as offered', () => {
    expect(bulkRepeatRow({ mixed: false, value: 'Every Mon' }, true)).toMatchObject({
      text: 'Every Mon',
      empty: false,
      picks: true,
    });
    expect(bulkRepeatRow({ mixed: false, value: null }, true)).toMatchObject({
      text: 'None',
      empty: true,
      picks: true,
    });
    expect(bulkRepeatRow({ mixed: true, value: 'Every Mon' }, true)).toMatchObject({
      text: 'Mixed',
      empty: false,
      picks: true,
    });
    expect(bulkRepeatRow({ mixed: true, value: null }, false)).toMatchObject({ text: 'Mixed', picks: false }); // Repeat… not offered: a done one among them
  });

  it('[UI-51] [UI-103] several tasks: the repeat they share, Mixed, or none', async () => {
    const a = await t.task({ title: 'a', do_date: FIXTURE_TODAY });
    const b = await t.task({ title: 'b', do_date: addDays(FIXTURE_TODAY, 1) });
    const c = await t.task({ title: 'c' });
    const repeatOf = async (...ids: string[]) => (await selectionSummary(t.ctx, await t.schema(), ids)).repeat;
    expect(await repeatOf(a, c)).toEqual({ mixed: false, value: null });
    await runOp(t, setRepeat, { ids: [a, b], phrase: 'every week' }); // each on its own day: Sun and Mon
    expect(await repeatOf(a, b)).toEqual({ mixed: true, value: 'Every Sun' });
    await runOp(t, setRepeat, { ids: [a, b], phrase: 'every day' });
    expect(await repeatOf(a, b)).toEqual({ mixed: false, value: 'Every day' });
    expect((await repeatOf(a, c)).mixed).toBe(true);
    await runOp(t, completeTasks, { ids: [c], subtasks: 'only-this' });
  });
});
