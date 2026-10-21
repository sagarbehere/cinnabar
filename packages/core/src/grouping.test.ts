import { describe, expect, it } from 'vitest';
import { groupingOf, groupingProblems, groupLabel, storedGroupField } from './grouping';

// [VIEW-18] A stored grouping is whatever sync or an import wrote (R-186): read, never trusted.

describe('a stored grouping', () => {
  it('[VIEW-18] reads as one a view may have, or none: never throws on what another device wrote', () => {
    expect(groupingOf({ group_by: { by: 'root' } })).toEqual({ by: 'root' });
    expect(groupingOf({ group_by: { by: 'field', field: 'due_date' } })).toEqual({ by: 'field', field: 'due_date' });
    for (const junk of [null, 'root', 7, [], { by: 'field' }, { by: 'field', field: 5 }, { by: 'field', field: 'energy' }, { by: 'colour' }]) {
      expect(groupingOf({ group_by: junk }), JSON.stringify(junk)).toBeNull();
    }
    expect(groupingProblems({ group_by: { by: 'field', field: 'energy' } })).toHaveLength(1);
    expect(groupingProblems({ group_by: null })).toEqual([]);
  });

  it('[VIEW-18] names the field it groups by, any text, for a rename and the view’s fields; nothing else names one', () => {
    expect(storedGroupField({ by: 'field', field: 'energy' })).toBe('energy');
    for (const other of [null, { by: 'root' }, { by: 'field', field: 5 }, 'field']) expect(storedGroupField(other)).toBeUndefined();
  });
});

describe('a grouping’s name (R-159)', () => {
  it('[VIEW-18] is one name: the editor’s picker shows it, the pill and the refusal say "by" it', () => {
    expect([groupLabel({ by: 'root' }), groupLabel({ by: 'field', field: 'due_date' })]).toEqual(['Top-level task', 'Due date']);
  });
});
