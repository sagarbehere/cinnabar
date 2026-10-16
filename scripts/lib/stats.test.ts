import { describe, expect, it } from 'vitest';
import { daysBefore, median, slowerThanBaseline } from './stats';
import { specIdsIn } from './spec-ids';

describe('the shared numbers and patterns of the test tooling (R-41)', () => {
  it('median: the middle value, the lower of two, 0 for none', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2);
    expect(median([])).toBe(0);
  });

  it('a window of days before a moment', () => {
    expect(daysBefore(new Date('2026-10-31T00:00:00Z'), 30)).toBe('2026-10-01T00:00:00.000Z');
  });

  it('spec IDs: only known areas, two digits', () => {
    expect(specIdsIn('it("[UI-07] [CMD-33] x [FOO-01] [UI-7]")')).toEqual(['UI-07', 'CMD-33']);
  });
});

describe('the performance budget against its baseline (ADR 051, R-90)', () => {
  it('names a measure more than 20% slower, with how much', () => {
    expect(slowerThanBaseline({ a: 100, b: 100, c: 100 }, { a: 119, b: 121, c: 80 }, ['a', 'b', 'c'])).toEqual([{ key: 'b', change: 0.21 }]);
  });
});
