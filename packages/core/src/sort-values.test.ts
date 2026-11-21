import { describe, expect, it } from 'vitest';
import { asPropKey } from '@cinnabar/filter';
import { zonedInstant } from './clock';
import { compareSortValues, groupColumns, groupReader, sortReader, type SortValue } from './sort-values';

describe('comparing sort values ([VIEW-11], [UI-101])', () => {
  const sorted = (values: SortValue[], dir: 'asc' | 'desc') => [...values].sort((a, b) => compareSortValues(a, b, dir));
  it('[UI-101] a date by its day; on the same day timed first, earliest first, whatever the direction (D113); empty last', () => {
    const v: SortValue[] = [
      null,
      { day: '2026-11-10', time: null },
      { day: '2026-11-09', time: null },
      { day: '2026-11-09', time: '17:00' },
      { day: '2026-11-10', time: '08:00' },
      { day: '2026-11-09', time: '09:30' },
    ];
    expect(sorted(v, 'asc')).toEqual([
      { day: '2026-11-09', time: '09:30' },
      { day: '2026-11-09', time: '17:00' },
      { day: '2026-11-09', time: null },
      { day: '2026-11-10', time: '08:00' },
      { day: '2026-11-10', time: null },
      null,
    ]);
    expect(sorted(v, 'desc')).toEqual([
      { day: '2026-11-10', time: '08:00' },
      { day: '2026-11-10', time: null },
      { day: '2026-11-09', time: '09:30' },
      { day: '2026-11-09', time: '17:00' },
      { day: '2026-11-09', time: null },
      null,
    ]);
    expect(compareSortValues({ day: '2026-11-09', time: '09:30' }, { day: '2026-11-09', time: '09:30' }, 'asc')).toBe(
      0,
    ); // the next field decides
  });
  it('[VIEW-11] other values in the direction, empty last either way', () => {
    expect(sorted(['b', null, 'a', 'c'], 'asc')).toEqual(['a', 'b', 'c', null]);
    expect(sorted([2, null, 3, 1], 'desc')).toEqual([3, 2, 1, null]);
  });
});

describe('a group and a sort read a date alike (R-395)', () => {
  it('[DATA-48] a stored date that isn’t one, with an instant that reads, has no group and no sort value; a fixed time groups on its local day', () => {
    const at = zonedInstant('2026-11-10', '08:00', 'Asia/Kolkata'); // 18:30 on the 9th in Los Angeles
    const zone = 'America/Los_Angeles';
    expect(groupReader({ date: 'due_date' })({ group_value: 'soon', group_at: at }, zone)).toBeNull();
    expect(groupReader({ date: 'due_date' })({ group_value: '2026-11-10', group_at: at }, zone)).toBe('2026-11-09');
    expect(groupReader({ date: 'due_date' })({ group_value: '2026-11-10', group_at: null }, zone)).toBe('2026-11-10');
    expect(groupReader({ date: 'do_date' })({ group_value: '2026-11-10' }, zone)).toBe('2026-11-10');
    const sort = sortReader({ properties: [] }, ['due_date']);
    expect(sort.valuesOf({ s0: 'soon', s0_time: '08:00', s0_at: at }, zone)).toEqual([null]);
  });

  it('[VIEW-18] ADR 212: a choice property’s group is the option id the task holds or inherits; one the property no longer has, or none, is no group', () => {
    const priority = { property: asPropKey('priority'), options: ['o-p1', 'o-p2'] };
    expect(groupColumns(priority)).toBe(', "priority" AS group_value');
    expect(groupReader(priority)({ group_value: 'o-p2' }, 'UTC')).toBe('o-p2');
    for (const gone of ['o-p9', null, 7, undefined])
      expect(groupReader(priority)({ group_value: gone ?? null }, 'UTC'), String(gone)).toBeNull();
  });
});
