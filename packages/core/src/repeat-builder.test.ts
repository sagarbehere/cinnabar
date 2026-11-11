// [UI-102] The repeat builder's controls (ADR 204 decision 14): made from a phrase or a day, made back into the one
// canonical phrase, the warnings a rule calls for, and the dates it can follow.
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { anchorChoices, builderStart, controlsFor, controlsOn, phraseOfControls, repeatOfControls, repeatWarnings, type RepeatControls } from './repeat-builder';
import type { PlanContext } from './repeat-plan';
import { weekFrom } from './repeat-rule';
import type { RepeatSubject } from './series-state';
import { repeatStored, repeatTestCore, type TestCore } from './testing';

let subjects: (...ids: string[]) => Promise<RepeatSubject[]>;
let plan: PlanContext;
let t: TestCore;
beforeEach(async () => void ({ t, plan, subjects } = await repeatTestCore())); // today is Sun 27 Sep 2026
const sunday = () => controlsOn(FIXTURE_TODAY);
const phrase = (c: Partial<RepeatControls>) => phraseOfControls({ ...sunday(), ...c }, 1);

describe('the controls and the phrase (ADR 204 decision 14)', () => {
  it('[UI-102] a day sets each frequency’s controls: weekly on its weekday, its day and weekday of the month, its date', () => {
    expect(phrase({})).toBe('every Sun');
    expect(phrase({ freq: 'daily', interval: 3 })).toBe('every 3 days');
    expect(phrase({ freq: 'monthly' })).toBe('every month on the 27th');
    expect(phrase({ freq: 'monthly', monthBy: 'weekday' })).toBe('every month on the 4th Sun');
    expect(phrase({ freq: 'yearly' })).toBe('every year on 27 Sep');
    expect(phrase({ weekDays: ['MO', 'WE'], from: 'completion', end: 'count', count: 5, anchor: 'due' })).toBe('every Mon and Wed after done 5 times from due');
    expect(phrase({ end: 'until' })).toBe('every Sun until 27 Sep 2027');
  });

  it('[UI-102] a phrase sets the controls, and they write it back as shown; the parts it doesn’t name keep the day’s', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    for (const typed of ['every 2 weeks on tue and fri', 'every month on the 1st and last day until 31 dec 2026', 'every month on the last fri 3 times', 'every year on 29 feb', 'every 4 days after done from due']) {
      const controls = controlsFor(await subjects(id), typed, plan) as RepeatControls;
      expect(controls, typed).toBeDefined();
      expect(controlsFor(await subjects(id), phraseOfControls(controls, 1) as string, plan), typed).toEqual(controls);
    }
    const weekly = controlsFor(await subjects(id), 'every 2 weeks on tue', plan) as RepeatControls;
    expect({ ...weekly, freq: 'monthly' as const }).toMatchObject({ monthDays: [27], nth: 4, weekday: 'SU' }); // kept from the day
    expect(controlsFor(await subjects(id), 'whenever', plan)).toBeUndefined();
  });

  it('[UI-102] Ends on starts a year after the day, the month’s last day when that year’s month is shorter (review F1 of 06020fe)', () => {
    expect(controlsOn('2026-09-30').until).toBe('2027-09-30');
    expect(controlsOn('2027-01-31').until).toBe('2028-01-31');
    expect(controlsOn('2028-02-29').until).toBe('2029-02-28');
    expect(controlsOn('2027-02-28').until).toBe('2028-02-28');
  });

  it('[UI-102] [DATA-27] the week’s days in order from its start', () => {
    expect(weekFrom(1)).toEqual(['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']);
    expect(weekFrom(7)).toEqual(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']);
    expect(weekFrom(6)).toEqual(['SA', 'SU', 'MO', 'TU', 'WE', 'TH', 'FR']);
  });

  it('[UI-102] controls that make no rule say why: no day, a number out of range', () => {
    expect(repeatOfControls({ ...sunday(), weekDays: [] }, 1)).toEqual({ problem: 'Pick at least one day.' });
    expect(repeatOfControls({ ...sunday(), freq: 'monthly', monthDays: [] }, 1)).toEqual({ problem: 'Pick at least one day of the month.' });
    expect(repeatOfControls({ ...sunday(), interval: 0 }, 1)).toEqual({ problem: 'Every takes a number from 1 to 999.' });
    expect(repeatOfControls({ ...sunday(), end: 'count', count: 1000 }, 1)).toEqual({ problem: 'After takes a number from 1 to 999.' });
    expect(repeatOfControls({ ...sunday(), freq: 'yearly', month: 4, day: 31 }, 1)).toEqual({ problem: 'That month has no such day.' });
    expect(phraseOfControls({ ...sunday(), weekDays: [] }, 1)).toBeUndefined();
  });

  it('[UI-102] it opens on the phrase typed, else the current repeat, else the date the repeat would follow', async () => {
    const id = await t.task({ title: 'Water plants', due_date: addDays(FIXTURE_TODAY, 1) }); // Mon 28 Sep
    expect(builderStart(await subjects(id), 'every 3 days', plan).text).toBe('every 3 days');
    expect(builderStart(await subjects(id), 'whenever', plan)).toEqual({ controls: controlsOn(addDays(FIXTURE_TODAY, 1)), text: 'every Mon' });
    await repeatStored(t, id, 'FREQ=MONTHLY;BYDAY=-1FR', { anchor: 'due' });
    expect(builderStart(await subjects(id), '', plan).text).toBe('every month on the last Fri from due');
  });
});

describe('the warnings', () => {
  it('[UI-102] a day of the month some months lack, with the last day instead; a 5th weekday, with the last; 29 Feb', () => {
    const [short] = repeatWarnings({ ...sunday(), freq: 'monthly', monthDays: [15, 31] }, plan);
    expect(short?.text).toBe('Months without a 31st are skipped.');
    expect(short?.fix?.label).toBe('Use the last day instead');
    expect(phraseOfControls(short?.fix?.controls as RepeatControls, 1)).toBe('every month on the 15th and last day');
    expect(repeatWarnings({ ...sunday(), freq: 'monthly', monthDays: [30] }, plan).map((w) => w.text)).toEqual(['Months without a 30th are skipped.']);
    const [fifth] = repeatWarnings({ ...sunday(), freq: 'monthly', monthBy: 'weekday', nth: 5, weekday: 'TU' }, plan);
    expect(fifth?.text).toBe('Months without a 5th Tue are skipped.');
    expect(phraseOfControls(fifth?.fix?.controls as RepeatControls, 1)).toBe('every month on the last Tue');
    expect(repeatWarnings({ ...sunday(), freq: 'yearly', month: 2, day: 29 }, plan)).toEqual([{ text: 'Years without 29 Feb are skipped.' }]);
    expect(repeatWarnings({ ...sunday(), freq: 'monthly', monthDays: [28, -1] }, plan)).toEqual([]);
  });

  it('[UI-102] ADR 204 Q8: several weeks after done, the next date in this week: said; one week, or on schedule, not', async () => {
    const wednesday = { clock: { ...t.ctx.clock, today: () => '2026-11-11' }, weekStart: 1 };
    const rule = { ...sunday(), interval: 5, weekDays: ['TH'] as const, from: 'completion' as const };
    expect(repeatWarnings(rule, wednesday).map((w) => w.text)).toEqual(['Done on a Wednesday, the next one is that week’s Thursday.']);
    expect(repeatWarnings({ ...rule, interval: 1 }, wednesday)).toEqual([]);
    expect(repeatWarnings({ ...rule, from: 'schedule' }, wednesday)).toEqual([]);
    expect(repeatWarnings({ ...rule, weekDays: ['TU'] }, wednesday)).toEqual([]); // next Tuesday is in a later week
  });
});

describe('the dates it can follow', () => {
  it('[UI-102] [DATA-53] the one the tasks follow with none named, then the due date and deadline every task has', async () => {
    const both = await t.task({ title: 'A', do_date: FIXTURE_TODAY, due_date: FIXTURE_TODAY, deadline: FIXTURE_TODAY });
    const due = await t.task({ title: 'B', due_date: FIXTURE_TODAY });
    expect(anchorChoices(await subjects(both))).toEqual([{ anchor: null, label: 'do date' }, { anchor: 'due', label: 'due date' }, { anchor: 'deadline', label: 'deadline' }]);
    expect(anchorChoices(await subjects(due))).toEqual([{ anchor: null, label: 'due date' }]);
    expect(anchorChoices(await subjects(both, due))).toEqual([{ anchor: null, label: 'each one’s date' }, { anchor: 'due', label: 'due date' }]);
  });
});
