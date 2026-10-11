import { describe, expect, it } from 'vitest';
import { BUILTIN_FIELDS, DATE_FIELDS, findField, FLAG_FIELDS, INHERITABLE_FIELDS, isDateField, isFlagField, KEYWORDS, keyProblem, ROW_FIELDS, TASKS_V_COLUMNS } from './fields';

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

  it('every built-in field has a label, a short label and a word; a property is read by its name (ADR 068, [UI-21])', () => {
    for (const f of BUILTIN_FIELDS) {
      expect(f.label, f.name).toMatch(/^[A-Z]/);
      expect(f.shortLabel, f.name).toMatch(/^[A-Z]/);
      expect(f.word, f.name).toMatch(/^[a-z]/);
    }
    expect(findField({ properties: [] }, 'due_date')).toMatchObject({ label: 'Due date', shortLabel: 'Due', word: 'due' });
    const ctx = { properties: [{ id: 'w', key: 'waiting_on', name: 'Waiting on', type: 'text' as const }] };
    expect(findField(ctx, 'waiting_on')).toMatchObject({ name: 'waiting_on', label: 'Waiting on', shortLabel: 'Waiting on', word: 'Waiting on' });
    expect(findField({ properties: [{ id: 'k', key: 'kind', type: 'text' }] }, 'kind')?.label).toBe('kind'); // no name: the key
  });

  it('[DATA-26] a key may not be a column, a field core adds, a text name or keyword, contain "__", or take a reserved date prefix (ADR 069)', () => {
    for (const name of [...TASKS_V_COLUMNS, ...ROW_FIELDS, ...KEYWORDS, ...BUILTIN_FIELDS.map((f) => f.alias), 'now']) {
      expect(keyProblem(name), name).not.toBeNull();
    }
    for (const key of ['deleted_at', 'purged_at', 'open_descendant_count', 'now', 'a__b', 'estimate__rank', 'due_time', 'deadline_at', 'do_where', 'Estimate', '1st', 'two words']) {
      expect(keyProblem(key), key).not.toBeNull();
    }
    for (const key of ['estimate', 'waiting_on', 'priority', 'energy', 'doing', 'dues', 'is_deleted', 'a_b']) expect(keyProblem(key), key).toBeNull();
    expect(keyProblem('due_time')).toBe('Keys starting with “due_” are kept for the app’s own date columns.');
  });
});
