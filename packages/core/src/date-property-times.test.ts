import { applyChanges, evaluateFilter, invertFilter, parseFilter, type Filter, type PropId } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import {
  dateEditValue,
  dateValue,
  dateValueGroup,
  editedDateValue,
  timedValueProblem,
  unknownZoneProblem,
} from './date-group';
import { taskPropId } from './ids';
import { maintenance } from './maintenance';
import { changePropertyType, createProperty, updateProperty } from './operations/properties';
import { setPropertyValue } from './operations/task-lists';
import { queryOutlineMarked } from './outline';
import { selectionSummary } from './selection-summary';
import { compareSortValues } from './sort-values';
import { valueProblem } from './task-values';
import { fixedClock, liveTasks, runOp, storedRows, testCore, writtenElsewhere, type TestCore } from './testing';

// [PROP-27] ADR 200 decision 16: a date property's value with a time, fixed like a deadline's. The clock is in Stockholm,
// at 09:00 there on Tuesday 10 November 2026.
const HERE = 'Europe/Stockholm';
const LA = 'America/Los_Angeles';
const TODAY = '2026-11-10';

let t: TestCore;
let review: PropId;
beforeEach(async () => {
  t = await testCore({ clock: fixedClock(TODAY, HERE) });
  review = await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
});

/** A task holding `value` of Review as stored, written as another device would. */
async function holding(title: string, value: unknown, values: Row = {}): Promise<string> {
  const id = await t.task({ title, ...values });
  await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, id, review), {
    task_id: id,
    property_id: review,
    value: JSON.stringify(value),
    isDeleted: 0,
  });
  return id;
}
const storedValue = async (id: string) => {
  const row = (await storedRows(t, 'task_prop')).find((r) => r.id === taskPropId(t.ctx, id, review));
  return row && typeof row.value === 'string' ? (JSON.parse(row.value) as unknown) : null;
};
const rowOf = async (id: string) => (await liveTasks(t)).find((r) => r.id === id)!;
const set = (ids: string[], value: unknown) => runOp(t, setPropertyValue, { ids, id: review, value });
const at = (date: string, time: string, zone = HERE) => zonedInstant(date, time, zone);

describe('a date property’s time (ADR 200 decision 16)', () => {
  it('[UI-51] [PROP-27] D149: the several-tasks pane sums a date property as its dates: shared day, time and zone; another time is Mixed (R-465)', async () => {
    const [a, b, c] = [
      await holding('a', dateValue('2026-11-09', '23:30', LA)),
      await holding('b', dateValue('2026-11-09', '23:30', LA)),
      await holding('c', dateValue('2026-11-09', '22:00', LA)),
    ];
    const sum = async (ids: string[]) => (await selectionSummary(t.ctx, await t.schema(), ids)).propertyDates.review;
    expect(await sum([a, b])).toEqual({
      mixed: false,
      value: { day: '2026-11-10', time: '08:30', elsewhere: { zone: LA, day: '2026-11-09', time: '23:30' } },
    });
    expect((await sum([a, c]))?.mixed).toBe(true); // the same date, another time
    expect((await selectionSummary(t.ctx, await t.schema(), [a])).properties.review).toBeUndefined(); // a date property only as a date
  });

  it('[PROP-27] a time picked takes the clock’s zone, on today without a date; stored as { date, time, zone, at } and read with its group', async () => {
    const a = await t.task({ title: 'Plan trip' });
    await set([a], dateEditValue({ time: '17:00' }));
    expect(await storedValue(a)).toEqual({ date: TODAY, time: '17:00', zone: HERE, at: at(TODAY, '17:00') });
    expect(await rowOf(a)).toMatchObject({
      review: TODAY,
      review__time: '17:00',
      review__zone: HERE,
      review__at: at(TODAY, '17:00'),
      review__own: TODAY,
      review__time__own: '17:00',
      review__zone__own: HERE,
      review__at__own: at(TODAY, '17:00'),
      review__from: a,
    });
  });

  it('[PROP-27] [DATA-46] a date alone keeps each task’s own time and zone; a time cleared leaves the date; the date cleared, all', async () => {
    const [la, plain] = [
      await holding('la', dateValue('2026-11-09', '23:30', LA)),
      await holding('plain', '2026-11-01'),
    ];
    await set([la, plain], '2026-11-20');
    expect(await storedValue(la)).toEqual({
      date: '2026-11-20',
      time: '23:30',
      zone: LA,
      at: at('2026-11-20', '23:30', LA),
    });
    expect(await storedValue(plain)).toBe('2026-11-20');
    await set([la], dateEditValue({ time: null }));
    expect(await storedValue(la)).toBe('2026-11-20');
    await set([la], dateEditValue({ time: '08:00' }));
    await set([la], null);
    expect(await storedValue(la)).toBeNull();
  });

  it('[PROP-27] D123: a zone this device doesn’t know keeps the time and zone with no instant, read as no time', async () => {
    const mars = await holding('mars', { date: '2026-11-09', time: '17:00', zone: 'Mars/Olympus' });
    await set([mars], '2026-11-12');
    expect(await storedValue(mars)).toEqual({ date: '2026-11-12', time: '17:00', zone: 'Mars/Olympus' });
    expect(await rowOf(mars)).toMatchObject({ review: '2026-11-12', review__time: null, review__at: null });
    expect(
      editedDateValue({ date: '2026-11-13' }, { date: '2026-11-12', time: '17:00', zone: HERE }, t.ctx.clock),
    ).toEqual(dateValue('2026-11-13', '17:00', HERE));
  });

  it('[PROP-27] [DATA-50] a stored value is read tolerantly: a time that doesn’t read is the date alone; a value with no date is none', async () => {
    const values: [string, unknown, Row][] = [
      [
        'unfit',
        { date: '2026-11-12', time: '17:00', zone: HERE, at: '2026-11-01T02:30:00.000Z' },
        { review: '2026-11-12', review__at: null },
      ],
      [
        'no instant',
        { date: '2026-11-12', time: '17:00', zone: HERE },
        { review: '2026-11-12', review__at: null, review__time: null },
      ],
      [
        'bad time',
        { date: '2026-11-12', time: '25:00', zone: HERE, at: at('2026-11-12', '17:00') },
        { review: '2026-11-12', review__time: null },
      ],
      ['no date', { time: '17:00', zone: HERE }, { review: null, review__at: null }],
      ['a number date', { date: 5 }, { review: null }],
      ['a list', ['2026-11-12'], { review: null }],
    ];
    for (const [title, v, read] of values) {
      const id = await holding(title, v);
      expect(await rowOf(id), title).toMatchObject(read);
      expect(dateValueGroup(v).time, title).toBeNull();
    }
  });

  it('[PROP-27] [DATA-48] [FILT-22] filters read a timed value on its instant’s local day, and compare it with now by its instant', async () => {
    const schema = async () => t.schema();
    await holding('la evening', dateValue('2026-11-09', '23:30', LA)); // 08:30 on the 10th here
    await holding('later', dateValue(TODAY, '17:00', HERE));
    await holding('untimed', '2026-11-09');
    const matching = async (text: string) => {
      const s = await schema();
      const r = parseFilter(text, s.filter);
      if (!r.ok) throw new Error(r.error.message);
      const filter: Filter = r.filter;
      const rows = await queryOutlineMarked(t.ctx, s, filter);
      const bySql = (await liveTasks(t))
        .filter((x) => rows.some((m) => m.id === x.id && m.matched))
        .map((x) => x.title)
        .sort();
      expect(
        (await liveTasks(t))
          .filter((x) => evaluateFilter(filter, x, s.compile))
          .map((x) => x.title)
          .sort(),
        text,
      ).toEqual(bySql);
      return bySql;
    };
    expect(await matching('review = today')).toEqual(['la evening', 'later']);
    expect(await matching('review = yesterday')).toEqual(['untimed']);
    expect(await matching('review < now')).toEqual(['la evening', 'untimed']);
    expect(await matching('review within next 9h')).toEqual(['later']); // now is 09:00 here (R-472): 17:00 is 8 hours on
  });

  it('[PROP-27] [UI-101] a sort by a date property puts its times first on a day, earliest first, by the day they show on', async () => {
    await holding('untimed', TODAY);
    await holding('five', dateValue(TODAY, '17:00', HERE));
    await holding('la', dateValue('2026-11-09', '23:30', LA)); // 08:30 today here
    await holding('tomorrow', '2026-11-11');
    const s = await t.schema();
    const rows = await queryOutlineMarked(t.ctx, s, { field: 'review', op: 'not_empty' }, { sortFields: ['review'] });
    const titles = new Map((await liveTasks(t)).map((x) => [x.id, x.title]));
    const values = new Map(rows.map((r) => [titles.get(r.id) ?? '', r.sort_values[0] ?? null]));
    expect(Object.fromEntries(values)).toEqual({
      untimed: { day: TODAY, time: null },
      five: { day: TODAY, time: '17:00' },
      la: { day: TODAY, time: '08:30' },
      tomorrow: { day: '2026-11-11', time: null },
    });
    expect([...values.keys()].sort((a, b) => compareSortValues(values.get(a)!, values.get(b)!, 'asc'))).toEqual([
      'la',
      'five',
      'untimed',
      'tomorrow',
    ]);
  });

  it('[PROP-27] [DATA-31] an inherited value comes down whole: its time with its date, hidden by a subtask’s own untimed date', async () => {
    await runOp(t, updateProperty, { id: review, edit: { inherited: true } });
    const parent = await holding('parent', dateValue(TODAY, '17:00', HERE));
    const follows = await t.task({ title: 'follows', parentId: parent });
    const own = await holding('own', '2026-11-12', { parentId: parent });
    expect(await rowOf(follows)).toMatchObject({
      review: TODAY,
      review__time: '17:00',
      review__at: at(TODAY, '17:00'),
      review__at__own: null,
      review__from: parent,
    });
    expect(await rowOf(own)).toMatchObject({ review: '2026-11-12', review__time: null, review__at: null });
  });

  it('[PROP-15] [PROP-27] D124: converted to text a time is YYYY-MM-DD HH:MM as set; text in that form read back in the clock’s zone', async () => {
    const la = await holding('la', dateValue('2026-11-09', '23:30', LA));
    await runOp(t, changePropertyType, { id: review, type: 'text', convert: true });
    expect(await storedValue(la)).toBe('2026-11-09 23:30');
    await runOp(t, changePropertyType, { id: review, type: 'date', convert: true });
    expect(await storedValue(la)).toEqual(dateValue('2026-11-09', '23:30', HERE));
  });

  it('[DATA-41] [PROP-27] D125: the repair takes a timed value as the date type’s, and sets text with a time aside alike in any zone', async () => {
    for (const zone of [HERE, LA]) {
      t = await testCore({ clock: fixedClock(TODAY, zone) });
      review = await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
      const timed = await holding('timed', dateValue(TODAY, '17:00', HERE));
      const late = await holding('late text', '2026-11-12 09:15'); // a text property's value written before the change
      await maintenance(t.ctx);
      expect(await storedValue(timed), zone).toEqual(dateValue(TODAY, '17:00', HERE));
      expect(await storedValue(late), zone).toBeNull();
      const row = (await storedRows(t, 'task_prop')).find((r) => r.id === taskPropId(t.ctx, late, review));
      expect(row?.orphaned, zone).toBe('"2026-11-12 09:15"');
    }
  });

  it('[PROP-27] [DATA-48] the planner of drops keeps a property’s own time on a date it sets, and passes an inherited value’s instant down', async () => {
    await runOp(t, updateProperty, { id: review, edit: { inherited: true } });
    const parent = await holding('parent', dateValue('2026-11-09', '23:30', LA)); // 08:30 on the 10th here
    const loose = await t.task({ title: 'loose' });
    const here = await holding('here', dateValue('2026-11-09', '20:00', HERE));
    const s = await t.schema();
    const rows = Object.fromEntries((await liveTasks(t)).map((r) => [r.id, r]));
    const filterOf = (text: string) => {
      const r = parseFilter(text, s.filter);
      if (!r.ok) throw new Error(r.error.message);
      return r.filter;
    };
    expect(s.invert.inheritedUnder(parent)).toMatchObject({
      review: '2026-11-09',
      review__at: at('2026-11-09', '23:30', LA),
    });
    const moved = applyChanges(rows[loose] as never, [{ field: 'parent_id', action: 'set', value: parent }], s.invert);
    expect(evaluateFilter(filterOf('review = today'), moved, s.compile)).toBe(true);
    expect(invertFilter(filterOf('review = today'), rows[here] as never, s.invert)).toEqual({
      ok: true,
      changes: [{ field: 'review', action: 'set', value: TODAY }],
    });
    const planned = applyChanges(rows[here] as never, [{ field: 'review', action: 'set', value: TODAY }], s.invert);
    expect(planned).toMatchObject({ review: TODAY, review__at: at(TODAY, '20:00') });
  });

  it('[PROP-27] [EXP-11] a write and an import refuse a timed value whose parts aren’t one, or whose zone is missing or unknown; an instant that doesn’t fit is taken', () => {
    const p = { name: 'Review', type: 'date' as const, options: [] };
    const ok = { date: TODAY, time: '17:00', zone: HERE, at: at(TODAY, '17:00') };
    expect(valueProblem(p, ok)).toBeNull();
    expect(valueProblem(p, { ...ok, at: '2026-11-01T02:30:00.000Z' })).toBeNull();
    expect(valueProblem(p, { date: TODAY, time: '17:00', zone: HERE })).toBeNull();
    expect(valueProblem(p, { ...ok, time: '5pm' })).toBe('Review needs a time of day (HH:MM) with its date.');
    expect(valueProblem(p, { ...ok, zone: '' })).toBe('Review needs its time’s zone.');
    expect(valueProblem(p, { ...ok, zone: 'Mars/Olympus' })).toBeNull(); // an edit keeps one (D123); the import refuses it
    expect(unknownZoneProblem({ ...ok, zone: 'Mars/Olympus' })).toBe('a zone this app knows, not “Mars/Olympus”');
    expect(unknownZoneProblem(ok)).toBeNull();
    expect(valueProblem(p, { ...ok, date: '2026-02-30' })).toMatch(/^Review needs a date \(YYYY-MM-DD\)/);
    expect(valueProblem(p, { ...ok, repeat: true })).toBeNull(); // a newer build's key, kept as the reader keeps it
    expect(valueProblem(p, { ...ok, at: 5 })).toBe('Review needs its instant as text.');
    expect(timedValueProblem('2026-11-10')).toBeUndefined();
  });
});
