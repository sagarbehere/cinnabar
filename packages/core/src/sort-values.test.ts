import { describe, expect, it } from 'vitest';
import { compareSortValues, type SortValue } from './sort-values';

describe('comparing sort values ([VIEW-11], [UI-101])', () => {
  const sorted = (values: SortValue[], dir: 'asc' | 'desc') => [...values].sort((a, b) => compareSortValues(a, b, dir));
  it('[UI-101] a date by its day; on the same day timed first, earliest first, whatever the direction (D113); empty last', () => {
    const v: SortValue[] = [null, { day: '2026-11-10', time: null }, { day: '2026-11-09', time: null }, { day: '2026-11-09', time: '17:00' }, { day: '2026-11-10', time: '08:00' }, { day: '2026-11-09', time: '09:30' }];
    expect(sorted(v, 'asc')).toEqual([
      { day: '2026-11-09', time: '09:30' }, { day: '2026-11-09', time: '17:00' }, { day: '2026-11-09', time: null },
      { day: '2026-11-10', time: '08:00' }, { day: '2026-11-10', time: null }, null,
    ]);
    expect(sorted(v, 'desc')).toEqual([
      { day: '2026-11-10', time: '08:00' }, { day: '2026-11-10', time: null },
      { day: '2026-11-09', time: '09:30' }, { day: '2026-11-09', time: '17:00' }, { day: '2026-11-09', time: null }, null,
    ]);
    expect(compareSortValues({ day: '2026-11-09', time: '09:30' }, { day: '2026-11-09', time: '09:30' }, 'asc')).toBe(0); // the next field decides
  });
  it('[VIEW-11] other values in the direction, empty last either way', () => {
    expect(sorted(['b', null, 'a', 'c'], 'asc')).toEqual(['a', 'b', 'c', null]);
    expect(sorted([2, null, 3, 1], 'desc')).toEqual([3, 2, 1, null]);
  });
});
