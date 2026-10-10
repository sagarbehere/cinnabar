import { describe, expect, it } from 'vitest';
import { BUILTIN_FIELDS, DATE_FIELDS, FLAG_FIELDS, INHERITABLE_FIELDS, isDateField, isFlagField } from './fields';

// R-01: the lists of built-in fields by kind are derived from the one catalogue.

describe('the built-in field catalogue', () => {
  it('[DATA-31] the dates, the yes/no fields and the inheritable fields', () => {
    expect(DATE_FIELDS).toEqual(['do_date', 'due_date', 'deadline']); // do_time is a time, not a date
    expect(FLAG_FIELDS).toEqual(['inbox', 'someday']); // [DATA-28], [DATA-30]
    expect(INHERITABLE_FIELDS).toEqual(['do_date', 'due_date', 'deadline', 'inbox', 'someday']);
  });

  it('the predicates agree with the lists, for every built-in field and for names that aren’t fields', () => {
    for (const f of BUILTIN_FIELDS) {
      expect(isDateField(f.name), f.name).toBe((DATE_FIELDS as readonly string[]).includes(f.name));
      expect(isFlagField(f.name), f.name).toBe((FLAG_FIELDS as readonly string[]).includes(f.name));
    }
    expect(isDateField('do')).toBe(false); // an alias is not a field name
    expect(isFlagField('urgent')).toBe(false);
  });
});
