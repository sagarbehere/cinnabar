import { describe, expect, expectTypeOf, it } from 'vitest';
import { NAMED_REL_DATES, NAMED_REL_RANGES } from './ast';
import {
  asPropId,
  asPropKey,
  BUILDER_FIELDS,
  BUILTIN_FIELDS,
  DATE_FIELD_OF_WORD,
  DATE_FIELDS,
  DATE_WORDS,
  isDateWord,
  findField,
  FLAG_FIELDS,
  INHERITABLE_FIELDS,
  isDateField,
  isFlagField,
  isInheritableField,
  KEYWORDS,
  keyProblem,
  PATCHED_FIELDS,
  QUICK_FIELDS,
  ROW_FIELDS,
  RULE_FIELDS,
  OPTION_COLORS,
  optionColor,
  PROPERTY_TYPES,
  SORT_FIELDS,
  STAMPED_FIELDS,
  TASKS_V_COLUMNS,
  typeLabel,
  YES_NO_FIELDS,
  type FieldType,
  type FlagField,
  type YesNoField,
} from './fields';

// R-01: the lists of built-in fields by kind are derived from the one catalogue.

describe('the built-in field catalogue', () => {
  it('[DATA-31] the dates, the yes/no fields and the inheritable fields', () => {
    expect(DATE_FIELDS).toEqual(['do_date', 'due_date', 'deadline']); // do_time is a time, not a date
    // R-460: the words in this order: a reminder's words name them so ([UI-105]), and a repeat's anchor falls to the first own one ([DATA-53])
    expect(DATE_WORDS).toEqual(['do', 'due', 'deadline']);
    expect(DATE_FIELD_OF_WORD).toEqual({ do: 'do_date', due: 'due_date', deadline: 'deadline' });
    expect(['do', 'deadline', 'do_date', 'time', 3, null].map(isDateWord)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(FLAG_FIELDS).toEqual(['inbox', 'someday']); // [DATA-28], [DATA-30]
    expect(YES_NO_FIELDS).toEqual(['inbox', 'someday', 'repeats']); // [FILT-24]
    expect(INHERITABLE_FIELDS).toEqual(['do_date', 'due_date', 'deadline', 'inbox', 'someday']);
  });

  it('[FILT-24] [CMD-60] `repeats` is a read-only yes/no: filtered by, never set as one (no flag, no rule, no inversion); quick entry reads a phrase for it', () => {
    expectTypeOf<FlagField>().toEqualTypeOf<'inbox' | 'someday'>(); // what `task.setFlag`, the panes and quick entry take
    expectTypeOf<YesNoField>().toEqualTypeOf<'inbox' | 'someday' | 'repeats'>();
    const repeats = BUILTIN_FIELDS.find((f) => f.name === 'repeats');
    expect(repeats && { type: repeats.type, settable: repeats.settable, alias: repeats.alias }).toEqual({
      type: 'boolean',
      settable: false,
      alias: 'repeats',
    });
    expect(isFlagField('repeats')).toBe(false);
    expect(RULE_FIELDS.some((f) => f.name === 'repeats')).toBe(false);
    expect(QUICK_FIELDS.find((f) => f.name === 'repeats')?.quick).toEqual({ aliases: ['repeat'], kind: 'repeat' }); // a phrase, never yes/no
    expect(TASKS_V_COLUMNS.has('repeats')).toBe(true);
    expect(keyProblem('repeats')).toBe('“repeats” is a name the app uses.');
  });

  it('[PROP-25] every type has a name and a hint; a custom property’s type is worded as a built-in’s (Q52)', () => {
    const types = [...new Set<FieldType>([...BUILTIN_FIELDS.map((f) => f.type), ...PROPERTY_TYPES])];
    for (const t of types)
      for (const form of ['name', 'hint'] as const) expect(typeLabel(t, form), `${t} ${form}`).toMatch(/\S/);
    expect(PROPERTY_TYPES.map((t) => typeLabel(t))).toEqual([
      'Text',
      'Long text',
      'URL',
      'Number',
      'Duration',
      'Date',
      'Yes / no',
      'Select',
      'Multi-select',
    ]);
    expect([typeLabel('boolean', 'hint'), typeLabel('status', 'hint'), typeLabel('multi_select', 'hint')]).toEqual([
      'yes / no',
      'open / done',
      'multi-select',
    ]);
  });

  it('[UI-21] [VIEW-11] [DROP-06] [CMD-37] [CMD-29] [DATA-05] every other list of built-ins comes from the catalogue too (R-119)', () => {
    const names = (fields: readonly { name: string }[]) => fields.map((f) => f.name);
    expect(names(BUILDER_FIELDS)).toEqual([
      'title',
      'notes',
      'status',
      'completed_at',
      'do_date',
      'due_date',
      'deadline',
      'tags',
      'inbox',
      'someday',
      'repeats',
      'created_at',
      'updated_at',
      'child_count',
    ]);
    expect(names(SORT_FIELDS)).toEqual([
      'do_date',
      'due_date',
      'deadline',
      'title',
      'status',
      'created_at',
      'updated_at',
      'completed_at',
    ]);
    expect(names(RULE_FIELDS)).toEqual(['status', 'do_date', 'due_date', 'deadline', 'tags', 'inbox', 'someday']);
    expect(QUICK_FIELDS.map((f) => [f.name, f.quick.aliases])).toEqual([
      ['do_date', ['do']],
      ['due_date', ['due']],
      ['deadline', []],
      ['tags', ['tag']],
      ['inbox', []],
      ['someday', []],
      ['repeats', ['repeat']],
    ]);
    expect(STAMPED_FIELDS).toEqual(['created_at', 'updated_at']);
    expect(PATCHED_FIELDS).toEqual(['title', 'notes', 'status', 'do_date', 'do_time', 'due_date', 'deadline']);
  });

  it('the predicates agree with the lists, for every built-in field and for names that aren’t fields', () => {
    for (const f of BUILTIN_FIELDS) {
      expect(isDateField(f.name), f.name).toBe((DATE_FIELDS as readonly string[]).includes(f.name));
      expect(isFlagField(f.name), f.name).toBe((FLAG_FIELDS as readonly string[]).includes(f.name));
      expect(isInheritableField(f.name), f.name).toBe('inherit' in f);
    }
    expect(isDateField('do')).toBe(false); // an alias is not a field name
    expect(isFlagField('urgent')).toBe(false);
    for (const name of ['toString', 'constructor', '__proto__', 'hasOwnProperty'])
      expect(isInheritableField(name), name).toBe(false); // R-149
  });

  it('every built-in field has a label, a short label and a word; a property is read by its name (ADR 068, [UI-21])', () => {
    for (const f of BUILTIN_FIELDS) {
      expect(f.label, f.name).toMatch(/^[A-Z]/);
      expect(f.shortLabel, f.name).toMatch(/^[A-Z]/);
      expect(f.word, f.name).toMatch(/^[a-z]/);
    }
    expect(findField({ properties: [] }, 'due_date')).toMatchObject({
      label: 'Due date',
      shortLabel: 'Due',
      word: 'due',
    });
    const ctx = {
      properties: [{ id: asPropId('w'), key: asPropKey('waiting_on'), name: 'Waiting on', type: 'text' as const }],
    };
    expect(findField(ctx, 'waiting_on')).toMatchObject({
      name: 'waiting_on',
      label: 'Waiting on',
      shortLabel: 'Waiting on',
      word: 'Waiting on',
    });
    expect(
      findField({ properties: [{ id: asPropId('k'), key: asPropKey('kind'), type: 'text' }] }, 'kind')?.label,
    ).toBe('kind'); // no name: the key
  });

  it('[DATA-26] a key may not be a column, a field core adds, a text name or keyword, contain "__", or take a reserved date prefix (ADR 069)', () => {
    for (const name of [...TASKS_V_COLUMNS, ...ROW_FIELDS, ...KEYWORDS, ...BUILTIN_FIELDS.map((f) => f.alias)]) {
      expect(keyProblem(name), name).not.toBeNull();
    }
    for (const name of [...NAMED_REL_DATES, ...NAMED_REL_RANGES]) expect(keyProblem(name), name).not.toBeNull(); // R-523: the catalogue's, each
    for (const key of [
      'deleted_at',
      'purged_at',
      'open_descendant_count',
      'now',
      'a__b',
      'estimate__rank',
      'due_time',
      'due_soon',
      'deadline_at',
      'do_where',
      'Estimate',
      '1st',
      'two words',
    ]) {
      expect(keyProblem(key), key).not.toBeNull();
    }
    for (const key of ['estimate', 'waiting_on', 'priority', 'energy', 'doing', 'dues', 'is_deleted', 'a_b'])
      expect(keyProblem(key), key).toBeNull();
    expect(keyProblem('due_soon')).toBe('Keys starting with “due_” are kept for the app’s own date columns.');
  });
});

describe('[DATA-12] an option’s colour (ADR 124 decision 4)', () => {
  it('[DATA-12] a colour this version draws reads as itself; none, or one it doesn’t know, reads as muted', () => {
    for (const c of OPTION_COLORS) expect(optionColor(c)).toBe(c);
    for (const odd of [undefined, null, 'purple', 'RED', 3]) expect(optionColor(odd)).toBe('mute');
  });
});
