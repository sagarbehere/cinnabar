import { describe, expect, it } from 'vitest';
import { daysBefore, median } from './stats';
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
