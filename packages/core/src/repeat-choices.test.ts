// [UI-102] What the repeat picker offers and says (ADR 204 decisions 12 and 13), from the tasks as `tasks_v` reads them.
import { addDays, formatDayDate } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_WORKDAYS } from './repeat-rule';
import {
  currentRepeat,
  repeatLabel,
  repeatPreview,
  repeatSuggestions,
  repeatTitle,
  skipHint,
  suggestionsOn,
} from './repeat-choices';
import { formatRepeat } from './repeat-phrase';
import { repeatPlan, type PlanContext } from './repeat-plan';
import type { RepeatSubject } from './series-state';
import { setRepeat } from './operations/repeats';
import { repeatStored, repeatTestCore, runOp, type TestCore } from './testing';

let t: TestCore;
let plan: PlanContext;
let subjects: (...ids: string[]) => Promise<RepeatSubject[]>;
beforeEach(async () => void ({ t, plan, subjects } = await repeatTestCore())); // today is Sun 27 Sep 2026
const on = (n: number) => addDays(FIXTURE_TODAY, n);
const date = (d: string) => formatDayDate(d, FIXTURE_TODAY);

describe('the suggestions (ADR 204 decision 13)', () => {
  it('[UI-102] from the date the repeat would follow: its weekday, its day of the month, its weekday of the month, its day of the year, its weekday of its month in the year, its month’s first or last workday', async () => {
    const sunday = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    expect(repeatSuggestions(await subjects(sunday), plan)).toEqual([
      'every day',
      'every workday',
      'every Sun',
      'every month on the 27th',
      'every month on the 4th Sun',
      'every year on 27 Sep',
      'every year on the 4th Sun of Sep',
    ]);
    const due = await t.task({ title: 'Pay rent', due_date: on(3) }); // the anchor is its due date: Wed 30 Sep, the month's last day and its 5th Wednesday
    expect(repeatSuggestions(await subjects(due), plan)).toEqual([
      'every day',
      'every workday',
      'every Wed',
      'every month on the last day',
      'every month on the last Wed',
      'every year on 30 Sep',
      'every year on the last Wed of Sep',
      'every month on the last workday',
    ]);
    const dateless = await t.task({ title: 'Someday' });
    expect(repeatSuggestions(await subjects(dateless), plan)).toEqual(repeatSuggestions(await subjects(sunday), plan)); // today's
    expect(repeatSuggestions(await subjects(sunday, due), plan)).toEqual([
      'every day',
      'every workday',
      'every week',
      'every month',
      'every year',
    ]);
  });

  it('[UI-102] review F2 of 23b7af7: no suggestion twice, even with one Workday the task’s date falls on', () => {
    const each = suggestionsOn(FIXTURE_TODAY, { weekStart: 1, workdays: ['SU'] }); // Sun 27 Sep
    expect(each).toEqual([...new Set(each)]);
    expect(each).toContain('every workday');
  });

  it('[UI-102] each is a phrase the write reads back as itself, so picking it sets what the row says', async () => {
    for (const d of [0, 3, 5, 33]) {
      const id = await t.task({ title: 'X', do_date: on(d) });
      const [s] = await subjects(id);
      for (const phrase of repeatSuggestions([s as RepeatSubject], plan)) {
        const read = repeatPlan(s as RepeatSubject, phrase, plan);
        expect(read.ok && formatRepeat(read.repeat, DEFAULT_WORKDAYS), phrase).toBe(phrase);
      }
    }
    expect(repeatLabel('every month on the 4th Sun')).toBe('Every month on the 4th Sun');
    const x = await t.task({ title: 'X' });
    expect(repeatTitle(await subjects(x))).toBe('Repeat “X”');
    expect(repeatTitle(await subjects(x, await t.task({ title: 'Y' })))).toBe('Repeat 2 tasks');
  });
});

describe('the current repeat and Skip this one’s hint', () => {
  it('[UI-102] the repeat every task has, as shown; one that can’t be read; none when one has none or they differ', async () => {
    const a = await t.task({ title: 'A', do_date: FIXTURE_TODAY });
    const b = await t.task({ title: 'B', do_date: FIXTURE_TODAY });
    const plain = await t.task({ title: 'C' });
    const broken = await t.task({ title: 'D' });
    for (const id of [a, b]) await repeatStored(t, id, 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE');
    await repeatStored(t, broken, 'FREQ=HOURLY');
    expect(currentRepeat(await subjects(a, b), DEFAULT_WORKDAYS)).toBe('every Mon and Wed');
    expect(currentRepeat(await subjects(broken), DEFAULT_WORKDAYS)).toBe('unreadable');
    expect(currentRepeat(await subjects(a, plain), DEFAULT_WORKDAYS)).toBeNull();
    expect(currentRepeat(await subjects(plain), DEFAULT_WORKDAYS)).toBeNull();
    expect(skipHint(await subjects(a), plan)).toBe(`next ${date(on(1))}`); // Mon 28 Sep
    expect(skipHint(await subjects(a, b), plan)).toBeUndefined();
    expect(skipHint(await subjects(plain), plan)).toBeUndefined();
  });
});

describe('the line above the list (ADR 204 decision 12)', () => {
  it('[UI-102] [DATA-53] R-424: two tasks refused, selected out of their stored order: the line names the one the write refuses', async () => {
    const alpha = await t.task({ title: 'Alpha', status: 'done' });
    const beta = await t.task({ title: 'Beta', status: 'done' });
    const said = repeatPreview(await subjects(beta, alpha), 'every mon', plan);
    expect(said?.lines).toEqual(['“Beta” is done: reopen it to repeat it.']);
    await expect(runOp(t, setRepeat, { ids: [beta, alpha], phrase: 'every mon' })).rejects.toThrow(
      '“Beta” is done: reopen it to repeat it.',
    );
  });

  it('[UI-102] one task: the phrase as shown and its next three dates, then the date it moves, or is set when it had none', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    expect(repeatPreview(await subjects(id), 'every 2 weeks on tue', plan)).toEqual({
      reads: true,
      label: 'Every 2 weeks on Tue',
      lines: [
        `Every 2 weeks on Tue · ${date(on(2))}, ${date(on(16))}, ${date(on(30))}`,
        `Do date moves to ${date(on(2))}`,
      ],
    });
    expect(repeatPreview(await subjects(id), 'every 3 days after done', plan)).toEqual({
      reads: true,
      label: 'Every 3 days after done',
      lines: [`Every 3 days after done · ${date(FIXTURE_TODAY)}, then every 3 days after each completion`],
    });
    const dateless = await t.task({ title: 'Pay rent' });
    expect(repeatPreview(await subjects(dateless), 'every month on the 1st from due', plan)?.lines[1]).toBe(
      `Due date set to ${date('2026-10-01')}`,
    );
    expect(repeatPreview(await subjects(id), '  ', plan)).toBeNull();
  });

  it('[UI-102] text that isn’t a repeat, and a phrase the write refuses: their words, muted', async () => {
    const id = await t.task({ title: 'Course', do_date: FIXTURE_TODAY });
    expect(repeatPreview(await subjects(id), 'whenever', plan)).toEqual({
      reads: false,
      lines: ['Not a repeat: try “every mon” or Custom…'],
    });
    expect(repeatPreview(await subjects(id), 'every mon until 1 sep 2026', plan)).toEqual({
      reads: false,
      lines: ['“every Mon until 1 Sep 2026” ends before its first date.'],
    });
    const done = await t.task({ title: 'Filed', status: 'done' });
    expect(repeatPreview(await subjects(id, done), 'every day', plan)).toEqual({
      reads: false,
      lines: ['“Filed” is done: reopen it to repeat it.'],
    });
  });

  it('[UI-102] several: the phrase when it gives each the same rule, else what was typed, each on its own day; how many dates move', async () => {
    const sun = await t.task({ title: 'A', do_date: FIXTURE_TODAY });
    const mon = await t.task({ title: 'B', do_date: on(1) });
    expect(repeatPreview(await subjects(sun, mon), 'every mon', plan)).toEqual({
      reads: true,
      label: 'Every Mon',
      lines: ['Every Mon', '2 tasks · 1 date moves'],
    });
    expect(repeatPreview(await subjects(sun, mon), 'every  week', plan)).toEqual({
      reads: true,
      label: 'Every week',
      lines: ['Every week · each on its own day', '2 tasks'],
    });
    expect(repeatPreview(await subjects(sun, mon), 'every tue', plan)?.lines[1]).toBe('2 tasks · 2 dates move');
  });

  it('[UI-102] the repeat a task already has: said so', async () => {
    const id = await t.task({ title: 'Water plants', do_date: on(1) });
    await repeatStored(t, id, 'FREQ=WEEKLY;WKST=MO;BYDAY=MO');
    expect(repeatPreview(await subjects(id), 'every monday', plan)).toEqual({
      reads: true,
      label: 'Every Mon',
      lines: ['Already repeats every Mon'],
    });
  });
});
