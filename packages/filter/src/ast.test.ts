import { describe, expect, it } from 'vitest';
import { filterLeaves, hasRawSql, isRelDate, mapFilterLeaves, NAMED_REL_DATES, type Filter } from './ast';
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

describe('walking a filter (R-08)', () => {
  const filter: Filter = {
    all: [
      { field: 'status', op: 'eq', value: 'open' },
      { not: { any: [{ under: 't1' }, { sql: 'estimate > 30' }] } },
      { any: [{ field: 'tags', op: 'has_any', value: ['work'] }] },
    ],
  };

  it('[PROP-11] [INV-17] reads every leaf, in order, through groups and negations', () => {
    expect(filterLeaves(filter)).toEqual([
      { field: 'status', op: 'eq', value: 'open' }, { under: 't1' }, { sql: 'estimate > 30' }, { field: 'tags', op: 'has_any', value: ['work'] },
    ]);
    expect(hasRawSql(filter)).toBe(true);
    expect(hasRawSql({ not: { field: 'title', op: 'contains', value: 'sql' } })).toBe(false); // a word, not a node (R-05)
  });

  it('[PROP-06] rewrites each leaf and keeps the groups and negations', () => {
    const renamed = mapFilterLeaves(filter, (l) => ('field' in l ? { ...l, field: l.field.toUpperCase() } : l));
    expect(renamed).toEqual({
      all: [
        { field: 'STATUS', op: 'eq', value: 'open' },
        { not: { any: [{ under: 't1' }, { sql: 'estimate > 30' }] } },
        { any: [{ field: 'TAGS', op: 'has_any', value: ['work'] }] },
      ],
    });
  });
});
