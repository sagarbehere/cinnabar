import { describe, expect, it } from 'vitest';
import { isRelDate, NAMED_REL_DATES } from './ast';
import { validateFilter } from './validate';

describe('relative dates', () => {
  it('[FILT-09] [DROP-02] a stored relative date is a named one or a whole number of days from today', () => {
    for (const name of NAMED_REL_DATES) expect(isRelDate(name), name).toBe(true);
    expect(isRelDate({ offsetDays: -2 })).toBe(true);
    for (const bad of ['next_week', 'someday', { offsetDays: 1.5 }, { nextDays: 7 }, null, 3]) expect(isRelDate(bad), JSON.stringify(bad)).toBe(false);
  });

  it('[FILT-09] a filter with an unknown relative date says so; a range still points to "within"', () => {
    const cond = (rel: unknown) => ({ field: 'do_date', op: 'eq', value: { rel } }) as never;
    expect(validateFilter(cond('someday'), { properties: [] }).map((i) => i.message)).toEqual(['do needs a date (YYYY-MM-DD) or a relative date such as today or today+3d.']);
    expect(validateFilter(cond('this_week'), { properties: [] }).map((i) => i.message)).toEqual(['Use "within" for ranges.']);
    expect(validateFilter(cond('today'), { properties: [] })).toEqual([]);
  });
});
