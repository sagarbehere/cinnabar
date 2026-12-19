import { addDays, asPropKey, parseFilter } from '@cinnabar/filter';
import {
  progressOf,
  recurrenceText,
  type BelowChoice,
  type TimeFormat,
  DEFAULT_WORKDAYS,
  type Weekdays,
} from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import {
  titleLineChips,
  progressShare,
  chipTitle,
  chipTone,
  previewChipLine,
  quarterHourChoices,
  dateLook,
  paneDate,
  zonePlace,
  filterSummary,
  viewSummary,
  formatAgo,
  formatDeadline,
  formatDue,
  formatHeaderDate,
  formatPaneDate,
  propertyDatePaneValue,
  propertyPaneValue,
  rowChips,
  formatDeletedAt,
  formatStatusTime,
  type ChipProperty,
} from './format';
import { FIXTURE_TODAY, fixtureOptionId } from '@cinnabar/filter/testing';
import { EDITOR_CONTEXT } from '../testing';

const TODAY = FIXTURE_TODAY; // Sunday
/** [UI-98] A viewer in UTC, 24-hour, unless a test says otherwise. */
const VIEWER: { timeZone: string; timeFormat: TimeFormat; workdays: Weekdays; below: BelowChoice } = {
  timeZone: 'UTC',
  timeFormat: '24h',
  workdays: DEFAULT_WORKDAYS,
  below: 'open', // [VIEW-22] every view's default
};
/** ADR 201: the dates as the default chips hold them, Due and Deadline (Do is off by default). */
const DUE: ChipProperty = { key: 'due_date', name: 'Due date', builtin: 'date' };
const DEADLINE: ChipProperty = { key: 'deadline', name: 'Deadline', builtin: 'date' };
const DATES: ChipProperty[] = [DUE, DEADLINE];

describe('chips', () => {
  it('[UI-11] deadlines are always absolute "Ddd D Mon", with the year when not current', () => {
    expect(formatDeadline('2026-10-03', TODAY)).toBe('Sat 3 Oct');
    expect(formatDeadline('2026-09-29', TODAY)).toBe('Tue 29 Sep');
    expect(formatDeadline('2027-01-05', TODAY)).toBe('Tue 5 Jan 2027');
  });

  it('[UI-27] on the phone a deadline within the next 6 days is its weekday alone, else "D Mon"', () => {
    const on = (days: number) => formatDeadline(addDays(TODAY, days), TODAY, true);
    expect([on(0), on(6), on(7), on(-7)]).toEqual(['Sun', 'Sat', '4 Oct', '20 Sep']); // today a Sunday; a week on and one passed, as dates
    expect(on(100)).toBe('5 Jan 2027'); // another year's, with its year
    const deadline = (phone: boolean) =>
      rowChips(
        { status: 'open', deadline: addDays(TODAY, 4) },
        { ...VIEWER, today: TODAY, chipProps: DATES, phone },
      ).find((c) => c.kind === 'deadline')?.text;
    expect([deadline(true), deadline(false)]).toEqual(['Thu', 'Thu 1 Oct']);
  });

  it('[UI-12] due dates are relative within six days, otherwise short; overdue is red', () => {
    expect(formatDue(TODAY, TODAY)).toBe('Due Today');
    expect(formatDue('2026-09-28', TODAY)).toBe('Due Tomorrow');
    expect(formatDue('2026-09-30', TODAY)).toBe('Due Wed');
    expect(formatDue('2026-10-03', TODAY)).toBe('Due Sat');
    expect(formatDue('2026-10-12', TODAY)).toBe('Due 12 Oct');
    expect(formatDue('2026-09-20', TODAY)).toBe('Due 20 Sep');
    expect(formatDue('2027-03-01', TODAY)).toBe('Due 1 Mar 2027');
  });

  it('[UI-11] [UI-12] [UI-98] [DATA-48] a date’s time follows it in the time format, on the instant’s local day for the viewer', () => {
    // a fixed time as tasks_v reads it; set in UTC unless a zone and its instant are given
    const fixed = (
      field: 'due' | 'deadline',
      date: string,
      time: string,
      zone = 'UTC',
      at = `${date}T${time}:00.000Z`,
    ) => {
      const [d, prefix] = field === 'due' ? ['due_date', 'due'] : ['deadline', 'deadline'];
      return { status: 'open', [d]: date, [`${prefix}_time`]: time, [`${prefix}_zone`]: zone, [`${prefix}_at`]: at };
    };
    const text = (task: Record<string, unknown>, o: Partial<typeof VIEWER> & { phone?: boolean } = {}) =>
      rowChips(task, { ...VIEWER, today: TODAY, chipProps: DATES, ...o }).map((c) => [c.text, c.tone]);
    expect(text(fixed('due', TODAY, '09:30'))).toEqual([['Due 09:30', 'plain']]); // today's time stands for "Today"
    expect(text(fixed('due', '2026-09-28', '17:00'))).toEqual([['Due Tomorrow 17:00', 'plain']]);
    expect(text(fixed('due', '2026-10-02', '17:00'), { timeFormat: '12h' })).toEqual([['Due Fri 5:00 pm', 'plain']]);
    expect(text(fixed('due', '2026-10-12', '08:00'))).toEqual([['Due 12 Oct 08:00', 'plain']]);
    expect(text(fixed('deadline', '2026-10-03', '17:00'))).toEqual([['Sat 3 Oct 17:00', 'red']]);
    expect(text(fixed('deadline', '2026-10-03', '17:00'), { phone: true })).toEqual([['Sat 17:00', 'red']]); // [UI-27]
    // [DATA-48] 02:00 on Monday in Kolkata is Sunday 13:30 in Los Angeles: today there, and so not overdue
    expect(
      text(fixed('due', '2026-09-28', '02:00', 'Asia/Kolkata', '2026-09-27T20:30:00.000Z'), {
        timeZone: 'America/Los_Angeles',
      }),
    ).toEqual([['Due 13:30', 'plain']]);
    // and 20:00 on Sunday in Los Angeles is already Monday in Kolkata: tomorrow there
    expect(
      text(fixed('due', TODAY, '20:00', 'America/Los_Angeles', '2026-09-28T03:00:00.000Z'), {
        timeZone: 'Asia/Kolkata',
      }),
    ).toEqual([['Due Tomorrow 08:30', 'plain']]);
    expect(text(fixed('due', '2026-09-26', '17:00'))).toEqual([['Due 26 Sep 17:00', 'red']]); // overdue by its day
  });

  it('[PROP-27] [UI-98] a date property’s chip: its day here, then its time in the time format; untimed, its date', () => {
    const review: ChipProperty = { key: asPropKey('review'), name: 'Review', type: 'date' };
    const kolkata = {
      status: 'open',
      review: '2026-10-01',
      review__time: '02:00',
      review__zone: 'Asia/Kolkata',
      review__at: '2026-09-30T20:30:00.000Z',
    };
    const text = (task: Record<string, unknown>, timeFormat: TimeFormat = '24h') =>
      rowChips(task, { ...VIEWER, timeFormat, today: TODAY, chipProps: [review] }).map((c) => c.text);
    expect(text(kolkata)).toEqual(['2026-09-30 20:30']); // 02:00 on the 1st in Kolkata is 20:30 on the 30th in UTC
    expect(text(kolkata, '12h')).toEqual(['2026-09-30 8:30 pm']);
    expect(text({ status: 'open', review: '2026-10-01' })).toEqual(['2026-10-01']);
  });

  it('[PROP-27] [UI-98] D149: in the panes a date property’s fixed time set at another wall clock has the zone line a deadline’s has (R-465)', () => {
    const review = { key: asPropKey('review'), name: 'Review', type: 'date' as const };
    const kolkata = {
      status: 'open',
      review: '2026-10-01',
      review__time: '02:00',
      review__zone: 'Asia/Kolkata',
      review__at: '2026-09-30T20:30:00.000Z',
    };
    expect(propertyPaneValue(kolkata, review, { ...VIEWER, timeFormat: '24h' })).toEqual({
      display: '2026-09-30 20:30',
      elsewhere: 'Thu 02:00 in Kolkata',
    });
    expect(propertyPaneValue(kolkata, review, { timeZone: 'Asia/Kolkata', timeFormat: '24h' })).toEqual({
      display: '2026-10-01 02:00',
    }); // set here
    expect(
      propertyPaneValue({ status: 'open', review: '2026-10-01' }, review, { ...VIEWER, timeFormat: '24h' }),
    ).toEqual({ display: '2026-10-01' }); // no time
    expect(
      propertyDatePaneValue(
        { day: '2026-09-30', time: '20:30', elsewhere: { zone: 'Asia/Kolkata', day: '2026-10-01', time: '02:00' } },
        '24h',
      ),
    ).toEqual({ display: '2026-09-30 20:30', elsewhere: 'Thu 02:00 in Kolkata' }); // a selection's shared one
    expect(propertyDatePaneValue(null, '24h')).toEqual({ display: null });
    expect(
      propertyPaneValue(
        { status: 'open', size: 3 },
        { key: asPropKey('size'), name: 'Size', type: 'number' },
        { ...VIEWER, timeFormat: '24h' },
      ),
    ).toEqual({ display: '3' });
  });

  it('[UI-99] [UI-100] a due time today is red from the minute after it, by the minute; another day’s, and a deadline’s, aren’t moved by it', () => {
    const due = (date: string, time: string) =>
      rowChips(
        { status: 'open', due_date: date, due_time: time, due_zone: 'UTC', due_at: `${date}T${time}:00.000Z` },
        { ...VIEWER, today: TODAY, chipProps: DATES },
      )[0];
    const chip = due(TODAY, '09:30');
    expect(chip).toMatchObject({ tone: 'plain', redFrom: Date.parse(`${TODAY}T09:31:00.000Z`) });
    if (!chip) throw new Error('no chip');
    expect(chipTone(chip, Date.parse(`${TODAY}T09:30:00.000Z`))).toBe('plain'); // at its minute
    expect(chipTone(chip, Date.parse(`${TODAY}T09:31:00.000Z`))).toBe('red'); // the minute after
    expect(due('2026-09-28', '09:30')).not.toHaveProperty('redFrom'); // tomorrow's: the new day decides
    expect(
      rowChips({ status: 'open', due_date: TODAY }, { ...VIEWER, today: TODAY, chipProps: DATES })[0],
    ).not.toHaveProperty('redFrom'); // untimed
  });

  it('[UI-98] D108: a pane shows a date’s time, and the wall clock where a fixed time was set when it differs', () => {
    expect(paneDate({ day: TODAY, time: '09:30', elsewhere: null }, TODAY, '24h')).toEqual({
      day: TODAY,
      text: 'Today 09:30',
    });
    expect(paneDate({ day: '2026-10-02', time: null, elsewhere: null }, TODAY, '12h')).toEqual({
      day: '2026-10-02',
      text: 'Fri 2 Oct',
    });
    expect(
      paneDate(
        { day: '2026-10-02', time: '04:30', elsewhere: { zone: 'Asia/Kolkata', day: '2026-10-02', time: '17:00' } },
        TODAY,
        '24h',
      ),
    ).toEqual({ day: '2026-10-02', text: 'Fri 2 Oct 04:30', elsewhere: '17:00 in Kolkata' });
    expect(
      paneDate(
        {
          day: '2026-10-02',
          time: '01:00',
          elsewhere: { zone: 'America/Los_Angeles', day: '2026-10-01', time: '16:00' },
        },
        TODAY,
        '12h',
      ).elsewhere,
    ).toBe('Thu 4:00 pm in Los Angeles');
    expect(zonePlace('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(zonePlace('UTC')).toBe('UTC');
    expect(zonePlace('Asia/Calcutta')).toBe('Kolkata'); // [DATA-42] an older name: the place by its current one
  });

  it('[PROP-13] [UI-08] ADR 190: the notes chip, in the view’s chip order, is an icon on a task whose notes hold more than white space', () => {
    const notes: ChipProperty = { key: 'notes', name: 'Notes', builtin: 'icon' };
    const priority: ChipProperty = { key: asPropKey('priority'), name: 'Priority', type: 'number' };
    const chips = (task: Record<string, unknown>) =>
      rowChips({ status: 'open', priority: 2, ...task }, { ...VIEWER, today: TODAY, chipProps: [notes, priority] });
    expect(chips({ notes: 'Call before 10' })).toEqual([
      { kind: 'builtin', text: '', tone: 'plain', icon: 'notes', label: 'Has notes' },
      { kind: 'prop', text: '2', tone: 'plain' },
    ]);
    for (const empty of [null, undefined, '', '  \n '])
      expect(chips({ notes: empty }).map((c) => c.kind)).toEqual(['prop']);
  });

  it('[UI-103] [UI-08] ADR 204: ↻, after Notes, says the repeat; muted when it can’t be read; on a done occurrence too', () => {
    const notes: ChipProperty = { key: 'notes', name: 'Notes', builtin: 'icon' };
    const repeats: ChipProperty = { key: 'repeats', name: 'Repeats', builtin: 'icon' };
    const chips = (task: Record<string, unknown>) =>
      rowChips({ status: 'open', ...task }, { ...VIEWER, today: TODAY, chipProps: [notes, repeats] });
    const recurrence = recurrenceText('FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE', 'schedule', 'do'); // as `recurrence` stores it
    expect(chips({ notes: 'Fill the can', recurrence })).toEqual([
      { kind: 'builtin', text: '', tone: 'plain', icon: 'notes', label: 'Has notes' },
      { kind: 'builtin', text: '', tone: 'plain', icon: 'repeat', label: 'Repeats every Mon and Wed' },
    ]);
    expect(chips({ recurrence: '{"v":2}' })).toEqual([
      { kind: 'builtin', text: '', tone: 'muted', icon: 'repeat', label: 'Repeat can’t be read' },
    ]);
    expect(chips({ status: 'done', repeat_of: 't1', repeat_date: '2026-09-20', copy_of: null })).toEqual([
      { kind: 'builtin', text: '', tone: 'plain', icon: 'repeat', label: 'Done occurrence of a repeating task' },
    ]);
    expect(chips({ recurrence: null })).toEqual([]);
  });

  it('[UI-56] [UI-08] in a narrow list overdue and the count stay on the title’s line, the rest go under it, each in order', () => {
    const all = rowChips(
      { status: 'open', open_descendant_count: 4, tags: ['vps'], do_date: '2026-09-20', due_date: '2026-09-25' },
      { ...VIEWER, today: TODAY, chipProps: DATES },
    );
    const { lead, rest } = titleLineChips(all);
    expect(lead.map((c) => c.kind)).toEqual(['overdue', 'open']);
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.some((c) => c.kind === 'overdue' || c.kind === 'open')).toBe(false);
    expect([...lead, ...rest]).toEqual(all); // read one after the other, they are [UI-08]'s order
    expect(titleLineChips(rest)).toEqual({ lead: [], rest }); // a row with neither keeps all its chips under the title
  });

  it('[UI-10] the chip is the number of open tasks below, at all levels, and absent when none are open', () => {
    expect(rowChips({ open_descendant_count: 19 }, { ...VIEWER, today: TODAY, chipProps: DATES })).toEqual([
      {
        kind: 'open',
        text: '19',
        tone: 'plain',
        counts: { kind: 'open', open: 19 },
        label: '19 open subtasks, at all levels',
      },
    ]);
    expect(rowChips({ open_descendant_count: 1 }, { ...VIEWER, today: TODAY, chipProps: DATES })[0]?.label).toBe(
      '1 open subtask, at all levels',
    );
    expect(
      rowChips({ open_descendant_count: 0, child_count: 3 }, { ...VIEWER, today: TODAY, chipProps: DATES }),
    ).toEqual([]); // all done: no chip
    expect(rowChips({ child_count: 0, open_child_count: 0 }, { ...VIEWER, today: TODAY, chipProps: DATES })).toEqual(
      [],
    );
    // The label adds how many the view shows, only when that's fewer.
    expect(
      rowChips({ open_descendant_count: 12 }, { ...VIEWER, today: TODAY, chipProps: DATES, shownBelow: 10 })[0]?.label,
    ).toBe('12 open subtasks, at all levels · 10 in this view');
    expect(
      rowChips({ open_descendant_count: 12 }, { ...VIEWER, today: TODAY, chipProps: DATES, shownBelow: 12 })[0]?.label,
    ).toBe('12 open subtasks, at all levels');
    expect(
      rowChips({ open_descendant_count: 12 }, { ...VIEWER, today: TODAY, chipProps: DATES, shownBelow: 10 })[0]?.text,
    ).toBe('12'); // the number itself never changes
  });

  it('[UI-10] [VIEW-22] in a view that shows progress, the chip is done of all below, "4/9", its bar the share done; "0/3" and "9/9" too; none when nothing below counts', () => {
    const progress = (task: Record<string, unknown>, shownBelow?: number) =>
      rowChips(task, { ...VIEWER, below: 'progress', today: TODAY, chipProps: DATES, shownBelow });
    expect(progress({ open_descendant_count: 5, done_descendant_count: 4 })).toEqual([
      {
        kind: 'progress',
        text: '4/9',
        tone: 'plain',
        counts: { kind: 'progress', open: 5, progress: { done: 4, total: 9 } },
        label: '4 of 9 done, at all levels',
      },
    ]);
    expect(progress({ open_descendant_count: 3, done_descendant_count: 0 })[0]?.text).toBe('0/3'); // nothing done yet
    expect(progress({ open_descendant_count: 0, done_descendant_count: 9 })[0]?.text).toBe('9/9'); // all done
    expect(progress({ open_descendant_count: 0, done_descendant_count: 0 })).toEqual([]);
    expect(progress({})).toEqual([]);
    // the view's part names the open ones it draws, only when fewer
    expect(progress({ open_descendant_count: 5, done_descendant_count: 4 }, 3)[0]?.label).toBe(
      '4 of 9 done, at all levels · 3 open in this view',
    );
    expect(progress({ open_descendant_count: 5, done_descendant_count: 4 }, 5)[0]?.label).toBe(
      '4 of 9 done, at all levels',
    );
    // the open count, every view's default, is unchanged: a parent with all done shows none
    expect(
      rowChips({ open_descendant_count: 0, done_descendant_count: 9 }, { ...VIEWER, today: TODAY, chipProps: DATES }),
    ).toEqual([]);
    expect(
      titleLineChips(progress({ open_descendant_count: 28, done_descendant_count: 12, tags: ['home'] })).lead.map(
        (c) => c.text,
      ),
    ).toEqual(['12/40']); // [UI-56] on the title's line, where the open count is
  });

  it('[UI-10] a progress bar fills with the share done, as a whole percentage', () => {
    expect(
      [
        [0, 3],
        [4, 5],
        [9, 0],
        [1, 2],
        [0, 0],
      ].map(([done, open]) =>
        progressShare(progressOf({ done_descendant_count: done!, open_descendant_count: open! })),
      ),
    ).toEqual(['0%', '44%', '100%', '33%', '0%']);
  });

  it('[UI-10] [UI-21] the view editor’s preview shows neither kind of a parent’s count', () => {
    const task = { open_descendant_count: 2, done_descendant_count: 1, due_date: '2026-09-30' };
    for (const below of ['open', 'progress'] as const)
      expect(previewChipLine(rowChips(task, { ...VIEWER, below, today: TODAY, chipProps: DATES }))).toBe('Due Wed');
  });

  it('[UI-09] tags show as #tag in the accent color', () => {
    expect(rowChips({ tags: ['sync', 'deep work'] }, { ...VIEWER, today: TODAY, chipProps: DATES })).toEqual([
      { kind: 'tag', text: '#sync', tone: 'accent', tag: 'sync', label: 'Show tasks tagged #sync' }, // [UI-66] its tooltip
      { kind: 'tag', text: '#deep work', tone: 'accent', tag: 'deep work', label: 'Show tasks tagged #deep work' },
    ]);
  });

  it('[UI-44] a value the task doesn’t hold itself is muted; without its own values, nothing is', () => {
    const task = { priority: fixtureOptionId('P1'), due_date: '2026-09-30', deadline: '2026-10-03' };
    const chipProps: ChipProperty[] = [
      {
        key: asPropKey('priority'),
        name: 'Priority',
        type: 'select',
        options: [{ id: fixtureOptionId('P1'), label: 'P1' }],
      },
      ...DATES,
    ];
    const muted = (own?: Parameters<typeof rowChips>[1]['own']) =>
      rowChips(task, { ...VIEWER, today: TODAY, chipProps, own }).map(
        (c) => `${c.kind}${c.inherited ? ' inherited' : ''}`,
      );
    expect(muted({ tags: [], due_date: '2026-09-30', props: {} })).toEqual([
      'prop inherited',
      'due',
      'deadline inherited',
    ]);
    expect(muted({ tags: [], deadline: '2026-10-03', props: { priority: fixtureOptionId('P1') } })).toEqual([
      'prop',
      'due inherited',
      'deadline',
    ]);
    expect(muted()).toEqual(['prop', 'due', 'deadline']);
  });

  it('[UI-08] chips come in order: overdue, open subtasks, tags, the view’s chips in its order, the dates among them (ADR 201)', () => {
    const task = {
      status: 'open',
      do_date: '2026-09-24',
      open_descendant_count: 2,
      tags: ['vps'],
      priority: fixtureOptionId('P1'),
      estimate: 60,
      due_date: '2026-09-30',
      deadline: '2026-10-03',
    };
    const chipProps: ChipProperty[] = [
      {
        key: asPropKey('priority'),
        name: 'Priority',
        type: 'select',
        options: [{ id: fixtureOptionId('P1'), label: 'P1' }],
      },
      { key: asPropKey('estimate'), name: 'Estimate', type: 'duration' },
    ];
    expect(
      rowChips(task, { ...VIEWER, today: TODAY, chipProps: [...chipProps, ...DATES] }).map((c) => [c.kind, c.text]),
    ).toEqual([
      ['overdue', 'Overdue'],
      ['open', '2'],
      ['tag', '#vps'],
      ['prop', 'P1'],
      ['prop', '1h'],
      ['due', 'Due Wed'],
      ['deadline', 'Sat 3 Oct'],
    ]);
    const chosen: ChipProperty[] = [
      DEADLINE,
      { key: 'do_date', name: 'Do date', builtin: 'date' },
      chipProps[0] as ChipProperty,
    ];
    expect(rowChips(task, { ...VIEWER, today: TODAY, chipProps: chosen }).map((c) => [c.kind, c.text])).toEqual([
      ['overdue', 'Overdue'],
      ['open', '2'],
      ['tag', '#vps'],
      ['deadline', 'Sat 3 Oct'],
      ['do', 'Do 24 Sep'],
      ['prop', 'P1'],
    ]);
    expect(rowChips(task, { ...VIEWER, today: TODAY, chipProps: [] }).map((c) => c.kind)).toEqual([
      'overdue',
      'open',
      'tag',
    ]); // none chosen: no dates either
  });

  it('[UI-21] the view editor’s preview line is the view’s chips that read as text, the dates among them; not the row’s own nor the notes icon', () => {
    const task = {
      status: 'open',
      do_date: '2026-09-24',
      open_descendant_count: 2,
      tags: ['vps'],
      priority: fixtureOptionId('P1'),
      notes: 'x',
      due_date: '2026-09-30',
      deadline: '2026-10-03',
    };
    const priority: ChipProperty = {
      key: asPropKey('priority'),
      name: 'Priority',
      type: 'select',
      options: [{ id: fixtureOptionId('P1'), label: 'P1' }],
    };
    const notes: ChipProperty = { key: 'notes', name: 'Notes', builtin: 'icon' };
    const line = (chipProps: ChipProperty[]) => previewChipLine(rowChips(task, { ...VIEWER, today: TODAY, chipProps }));
    expect(line([notes, priority, DUE, DEADLINE])).toBe('P1 · Due Wed · Sat 3 Oct');
    expect(line([DEADLINE, { key: 'do_date', name: 'Do date', builtin: 'date' }])).toBe('Sat 3 Oct · Do 24 Sep');
    expect(line([])).toBe('');
  });

  it('[UI-08] D114: the do date’s chip is worded as the due chip, its time as stored, and never red', () => {
    const DO: ChipProperty = { key: 'do_date', name: 'Do date', builtin: 'date' };
    const doChip = (task: Record<string, unknown>, format: TimeFormat = '24h') =>
      rowChips({ status: 'open', ...task }, { ...VIEWER, timeFormat: format, today: TODAY, chipProps: [DO] }).find(
        (c) => c.kind === 'do',
      );
    expect(doChip({ do_date: TODAY })).toEqual({ kind: 'do', text: 'Do Today', tone: 'plain' });
    expect(doChip({ do_date: addDays(TODAY, 1) })?.text).toBe('Do Tomorrow');
    expect(doChip({ do_date: addDays(TODAY, -1) })?.text).toBe('Do 26 Sep'); // yesterday by its date: a heading says Yesterday, a chip doesn't ([VIEW-18])
    expect(doChip({ do_date: addDays(TODAY, 5) })?.text).toBe('Do Fri');
    expect(doChip({ do_date: addDays(TODAY, 15) })?.text).toBe('Do 12 Oct');
    expect(doChip({ do_date: TODAY, do_time: '09:30' })?.text).toBe('Do 09:30');
    expect(doChip({ do_date: TODAY, do_time: '09:30' }, '12h')?.text).toBe('Do 9:30 am');
    expect(doChip({ do_date: addDays(TODAY, 5), do_time: '17:00' })?.text).toBe('Do Fri 17:00');
    expect(doChip({ do_date: addDays(TODAY, -3) })).toEqual({ kind: 'do', text: 'Do 24 Sep', tone: 'plain' }); // past: the Overdue chip is red, not this
    expect(doChip({})).toBeUndefined();
  });

  it('[UI-08] [UI-12] the overdue chip and an overdue due date are red, by core’s judgement', () => {
    const tones = (task: Record<string, unknown>) =>
      rowChips(task, { ...VIEWER, today: TODAY, chipProps: DATES }).map((c) => `${c.kind} ${c.tone}`);
    expect(tones({ status: 'open', do_date: '2026-09-20', due_date: '2026-09-20' })).toEqual([
      'overdue red',
      'due red',
    ]);
    expect(tones({ status: 'done', do_date: '2026-09-20', due_date: TODAY })).toEqual(['due plain']);
  });

  it('[UI-75] a yes/no chip shows the property’s name when yes, and nothing when no (ADR 071)', () => {
    const chipProps: ChipProperty[] = [{ key: asPropKey('urgent'), name: 'Urgent', type: 'boolean' }];
    const props = (urgent: unknown) =>
      rowChips({ status: 'open', urgent }, { ...VIEWER, today: TODAY, chipProps })
        .filter((c) => c.kind === 'prop')
        .map((c) => c.text);
    expect(props(true)).toEqual(['Urgent']);
    expect(props(false)).toEqual([]);
  });

  it('[VIEW-10] open tasks with a do date before today are marked overdue', () => {
    const overdue = (t: Record<string, unknown>) =>
      rowChips(t, { ...VIEWER, today: TODAY, chipProps: DATES }).some((c) => c.kind === 'overdue');
    expect(overdue({ status: 'open', do_date: '2026-09-24' })).toBe(true);
    expect(overdue({ status: 'open', do_date: TODAY })).toBe(false);
    expect(overdue({ status: 'done', do_date: '2026-09-24' })).toBe(false);
  });
});

describe('filter pill', () => {
  it('[VIEW-04] [UI-45] the filter pill spells out the whole filter and grouping, "by top-level task"', () => {
    const r = parseFilter('open & do <= today', { properties: [] });
    if (!r.ok) throw new Error(r.error.message);
    expect(filterSummary(r.filter, { properties: [] }, { by: 'root' })).toBe('open · do ≤ today · by top-level task');
    expect(filterSummary({ all: [] }, { properties: [] }, null)).toBe('all tasks');
  });

  it('[VIEW-04] a date grouping reads by its label, never the column name (ADR 068)', () => {
    expect(filterSummary({ all: [] }, { properties: [] }, { by: 'field', field: 'do_date' })).toBe(
      'all tasks · by do date',
    );
    expect(filterSummary({ all: [] }, { properties: [] }, { by: 'field', field: 'due_date' })).toBe(
      'all tasks · by due date',
    );
    expect(filterSummary({ all: [] }, { properties: [] }, { by: 'field', field: 'deadline' })).toBe(
      'all tasks · by deadline',
    );
  });
  it('[PROP-18] a view that needs repair shows its problem in place of its filter, which may not even format (ADR 098)', () => {
    const broken = { field: 'energy', op: 'eq' as const, value: 'x' };
    expect(viewSummary('Unknown field "energy".', broken, { properties: [] }, null)).toBe(
      'Needs repair: Unknown field "energy".',
    );
    expect(viewSummary(undefined, { all: [] }, { properties: [] }, null)).toBe('all tasks');
  });
});

describe('formatStatusTime', () => {
  const at = (iso: string) => Date.parse(iso);
  it('[UI-76] a clock time today, with the weekday within six days, else the date; in the clock’s zone', () => {
    expect(formatStatusTime(at('2026-10-30T09:14:00.000Z'), '2026-10-30', 'UTC', '24h')).toBe('09:14');
    expect(formatStatusTime(at('2026-10-27T09:14:00.000Z'), '2026-10-30', 'UTC', '24h')).toBe('Tue 09:14');
    expect(formatStatusTime(at('2026-10-24T23:59:00.000Z'), '2026-10-30', 'UTC', '24h')).toBe('Sat 23:59'); // six days back
    expect(formatStatusTime(at('2026-10-23T09:14:00.000Z'), '2026-10-30', 'UTC', '24h')).toBe('23 Oct 09:14'); // seven
    expect(formatStatusTime(at('2025-12-30T09:14:00.000Z'), '2026-10-30', 'UTC', '24h')).toBe('30 Dec 2025 09:14');
    expect(formatStatusTime(at('2026-10-29T20:00:00.000Z'), '2026-10-30', 'Asia/Kolkata', '24h')).toBe('01:30'); // already today there
    expect(formatStatusTime(at('2026-10-31T08:00:00.000Z'), '2026-10-30', 'UTC', '24h')).toBe('31 Oct 08:00'); // a clock set back: a day ahead
    // B-125: in the time format ([UI-98])
    expect(formatStatusTime(at('2026-10-27T21:14:00.000Z'), '2026-10-30', 'UTC', '12h')).toBe('Tue 9:14 pm');
  });
});

describe('formatDeletedAt', () => {
  it('[UI-63] says when a task went to the Trash, in the clock’s zone (ADR 073)', () => {
    expect(formatDeletedAt('2026-09-30T08:35:00.000Z', '2026-09-30', 'Asia/Kolkata', '24h')).toBe('Today 14:05');
    expect(formatDeletedAt('2026-09-28T03:30:00.000Z', '2026-09-30', 'Asia/Kolkata', '24h')).toBe('Mon 28 Sep');
    // 20:00 UTC on the 29th is already the 30th in Kolkata, still the 29th in Los Angeles.
    expect(formatDeletedAt('2026-09-29T20:00:00.000Z', '2026-09-30', 'Asia/Kolkata', '24h')).toBe('Today 01:30');
    expect(formatDeletedAt('2026-09-30T08:35:00.000Z', '2026-09-30', 'Asia/Kolkata', '12h')).toBe('Today 2:05 pm'); // B-125: [UI-98]
    expect(formatDeletedAt('2026-09-29T20:00:00.000Z', '2026-09-30', 'America/Los_Angeles', '24h')).toBe('Tue 29 Sep');
    expect(formatDeletedAt(null, '2026-09-30', 'Asia/Kolkata', '24h')).toBe(''); // R-219: synced without a time; one that isn't an instant core reads as null (R-479, `timestamps-read.test.ts`)
  });
});

describe('dates in the panes and the header (ADR 073)', () => {
  it('[UI-05] [UI-51] a pane says Today for today, else the day and date', () => {
    expect(formatPaneDate(TODAY, TODAY)).toBe('Today');
    expect(formatPaneDate('2026-09-28', TODAY)).toBe('Mon 28 Sep'); // tomorrow by its date, not its word (R-478)
    expect(formatPaneDate('2026-09-26', TODAY)).toBe('Sat 26 Sep'); // yesterday likewise
  });
  it('[UI-04] the header’s date is written out', () => {
    expect(formatHeaderDate(TODAY)).toBe('Sunday, 27 September');
    expect(formatHeaderDate('2026-10-05')).toBe('Monday, 5 October');
  });
  it('[UI-05] how long ago the last change was', () => {
    const now = '2026-09-27T12:00:00.000Z';
    expect(formatAgo('2026-09-27T11:59:45.000Z', now)).toBe('just now');
    expect(formatAgo('2026-09-27T11:55:00.000Z', now)).toBe('5m ago');
    expect(formatAgo('2026-09-27T10:00:00.000Z', now)).toBe('2h ago');
    expect(formatAgo('2026-09-24T12:00:00.000Z', now)).toBe('3d ago');
  });
});

describe('a chip naming an option removed on another device', () => {
  it('[DATA-12] reads “Unknown option”, muted, and its tooltip says why (ADR 087)', () => {
    const priority: ChipProperty = {
      key: asPropKey('priority'),
      name: 'Priority',
      type: 'select',
      options: [{ id: 'o-p1', label: 'P1' }],
    };
    const [chip] = rowChips({ priority: 'gone' }, { ...VIEWER, today: TODAY, chipProps: [priority] });
    expect(chip).toEqual({ kind: 'prop', text: 'Unknown option', tone: 'muted' });
    expect(chipTitle(chip!)).toBe('An option removed on another device');
    expect(rowChips({ priority: 'o-p1' }, { ...VIEWER, today: TODAY, chipProps: [priority] })[0]).toEqual({
      kind: 'prop',
      text: 'P1',
      tone: 'plain',
    });
    expect(chipTitle({ tone: 'plain', inherited: true })).toBe('Inherited from a parent task');
    expect(chipTitle({ tone: 'plain' })).toBeUndefined();
  });
});

describe('one look and one name (R-159)', () => {
  it('[UI-05] [UI-11] the do date today has the star, a deadline is red, in the panes and on the chips alike', () => {
    expect(dateLook('do_date', FIXTURE_TODAY, FIXTURE_TODAY)).toEqual({ star: true, red: false });
    expect(dateLook('do_date', '2020-01-01', FIXTURE_TODAY)).toEqual({ star: false, red: false });
    expect(dateLook('deadline', FIXTURE_TODAY, FIXTURE_TODAY)).toEqual({ star: false, red: true });
    expect(
      rowChips({ deadline: '2020-01-01' }, { ...VIEWER, today: FIXTURE_TODAY, chipProps: DATES }).find(
        (c) => c.kind === 'deadline',
      )?.tone,
    ).toBe('red');
  });

  it('[VIEW-18] the filter pill says "by" a grouping by its one name (core’s groupLabel)', () => {
    const r = parseFilter('open', { properties: [] });
    if (!r.ok) throw new Error('the filter reads');
    expect(filterSummary(r.filter, { properties: [] }, { by: 'field', field: 'due_date' })).toBe('open · by due date');
    expect(filterSummary(r.filter, EDITOR_CONTEXT, { by: 'field', field: asPropKey('priority') })).toBe(
      'open · by priority',
    ); // ADR 212, [UI-45]
  });
});

describe('[UI-106] the morning time’s choices', () => {
  it('[UI-106] every quarter of an hour in the time format, and the stored time in its place when it is another', () => {
    const c = quarterHourChoices('09:00', '24h');
    expect([c.length, c[0], c[37]]).toEqual([
      96,
      { value: '00:00', label: '00:00' },
      { value: '09:15', label: '09:15' },
    ]);
    expect(quarterHourChoices('09:00', '12h')[36]).toEqual({ value: '09:00', label: '9:00 am' });
    const odd = quarterHourChoices('07:10', '24h');
    expect([odd.length, odd[29]]).toEqual([97, { value: '07:10', label: '07:10' }]);
  });
});
