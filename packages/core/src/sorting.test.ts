import { describe, expect, it } from 'vitest';
import { isManualSort, sortingOf, sortProblems, sortsSubtasks } from './sorting';

describe('a view’s sort (R-72, ADR 124 decision 3)', () => {
  const byDo = { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] };

  it('[VIEW-11] a sort a view may have reads as itself; "Sort subtasks too" off is kept', () => {
    expect(sortingOf({ sort: { kind: 'manual' } })).toEqual({ kind: 'manual' });
    expect(sortingOf({ sort: byDo })).toEqual(byDo);
    expect(sortingOf({ sort: { ...byDo, subtasks: false } })).toEqual({ ...byDo, subtasks: false });
    expect(sortProblems({ sort: byDo })).toEqual([]);
    expect(sortsSubtasks(sortingOf({ sort: byDo }))).toBe(true);
    expect(sortsSubtasks(sortingOf({ sort: { ...byDo, subtasks: false } }))).toBe(false);
  });

  it('[VIEW-11] a sort this version can’t read reads as manual and says why: an unknown kind, fields that aren’t a list, a field with no direction', () => {
    for (const sort of [
      { kind: 'smart', by: 'urgency' },
      { kind: 'fields', fields: 'do_date' },
      { kind: 'fields', fields: [{ field: 'do_date' }] },
      { kind: 'fields', fields: [{ field: 'do_date', dir: 'up' }] },
      { kind: 'fields', fields: [], subtasks: 'no' },
      null,
      'manual',
    ]) {
      expect(sortingOf({ sort }), JSON.stringify(sort)).toEqual({ kind: 'manual' });
      expect(isManualSort({ sort }), JSON.stringify(sort)).toBe(true);
      expect(sortProblems({ sort }), JSON.stringify(sort)).toEqual(['Views are sorted by hand or by fields.']);
    }
  });
});
