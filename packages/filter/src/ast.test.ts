import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { filterArb } from './arbitraries';
import {
  filterLeaves,
  hasRawSql,
  isFilter,
  isRelDate,
  LIST_OPS,
  mapFilterLeaves,
  NAMED_REL_DATES,
  NAMED_REL_RANGES,
  type Filter,
} from './ast';
import { validateFilter } from './validate';

describe('a stored filter’s form (B-04)', () => {
  it('[PROP-12] every filter the language makes has it, as stored (through JSON): a view holding one never needs repair for it (review F1)', () => {
    fc.assert(
      fc.property(filterArb, (f) => {
        expect(isFilter(JSON.parse(JSON.stringify(f))), JSON.stringify(f)).toBe(true);
      }),
      { numRuns: 1000 },
    );
    const leaves: Filter[] = [
      { field: 'do_date', op: 'within', value: { rel: 'this_week' } },
      { field: 'do_date', op: 'lt', value: { rel: { offsetDays: -2 } } },
      { field: 'deadline', op: 'within', value: { rel: { nextDays: 7 } } },
      { field: 'tags', op: 'has_none', value: ['home', 'work'] },
      { field: 'notes', op: 'is_empty' },
      { under: 'a1', includeSelf: true },
      { under: 'a1' },
      { sql: 'priority > 2' },
      { not: { all: [] } },
      { any: [] },
      ...NAMED_REL_DATES.map((rel): Filter => ({ field: 'do_date', op: 'eq', value: { rel } })),
      ...NAMED_REL_RANGES.map((rel): Filter => ({ field: 'do_date', op: 'within', value: { rel } })),
      ...LIST_OPS.map((op): Filter => ({ field: 'tags', op, value: [] })),
    ];
    for (const f of leaves) expect(isFilter(f), JSON.stringify(f)).toBe(true);
  });

  it('[PROP-12] a stored value without a filter’s form doesn’t have it', () => {
    const refused: unknown[] = [
      null,
      3,
      'open',
      [],
      {},
      { all: null },
      { all: [{}] },
      { not: 'x' },
      { sql: 3 },
      { all: [], any: [] },
      { under: 3 },
      { field: 'title' },
      { field: 'title', op: 'like', value: 'x' },
      { field: 3, op: 'eq', value: 'x' },
      { field: 'title', op: 'eq', value: { x: 1 } },
      { field: 'title', op: 'eq', value: [{}] },
    ];
    for (const v of refused) expect(isFilter(v), JSON.stringify(v)).toBe(false);
  });
});

describe('relative dates', () => {
  it('[FILT-09] [DROP-02] a stored relative date is a named one or a whole number of days from today', () => {
    for (const name of NAMED_REL_DATES) expect(isRelDate(name), name).toBe(true);
    expect(isRelDate({ offsetDays: -2 })).toBe(true);
    // [FILT-26] weeks, months, years, and a day's name
    for (const good of [
      { offset: -2, unit: 'w' },
      { offset: 1, unit: 'y' },
      { weekday: 7, which: 'last' },
    ])
      expect(isRelDate(good), JSON.stringify(good)).toBe(true);
    for (const bad of [
      'next_week',
      'someday',
      { offsetDays: 1.5 },
      { nextDays: 7 },
      null,
      3,
      { offset: 2, unit: 'd' },
      { offset: 2, unit: 'w', extra: 1 },
      { offset: 2 },
      { weekday: 0, which: 'coming' },
      { weekday: 8, which: 'coming' },
      { weekday: 1, which: 'next' },
    ])
      expect(isRelDate(bad), JSON.stringify(bad)).toBe(false);
  });

  it('[FILT-09] a filter with an unknown relative date says so; a range still points to "within"', () => {
    const cond = (rel: unknown) => ({ field: 'do_date', op: 'eq', value: { rel } }) as never;
    expect(validateFilter(cond('someday'), { properties: [] }).map((i) => i.message)).toEqual([
      'do needs a date (YYYY-MM-DD) or a relative date such as today or today+3d.',
    ]);
    expect(validateFilter(cond('this_week'), { properties: [] }).map((i) => i.message)).toEqual([
      'Use "within" for ranges.',
    ]);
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
      { field: 'status', op: 'eq', value: 'open' },
      { under: 't1' },
      { sql: 'estimate > 30' },
      { field: 'tags', op: 'has_any', value: ['work'] },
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
