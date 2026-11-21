import { parseFilter } from '@cinnabar/filter';
import { schema } from '@cinnabar/filter/testing';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DURATION_EXAMPLE, fieldValueText, formatValue, notAValue, notAValueNote, parseValue } from './values';

// R-02, ADR 071: one codec; what it writes, it reads back.

const options = [
  { id: 'o1', label: 'High' },
  { id: 'o2', label: 'Very low' },
];
const def = (type: string) => ({ type, options, name: 'Urgent' });

describe('the value codec', () => {
  it('[PROP-20] [PROP-15] for every type, a value written as text reads back to the same value', () => {
    const values: [string, unknown][] = [
      ['text', 'hello'],
      ['long_text', 'two\nlines'],
      ['url', 'https://x.y'],
      ['number', 3.5],
      ['number', 0],
      ['duration', 90],
      ['duration', 0],
      ['date', '2026-10-11'],
      ['boolean', true],
      ['boolean', false],
      ['select', 'o2'],
      ['multi_select', ['o1', 'o2']],
    ];
    for (const [type, v] of values)
      expect(parseValue(def(type), formatValue(def(type), v) ?? ''), `${type} ${String(v)}`).toEqual(v);
  });

  it("[PROP-20] text that isn't a value of the type reads as nothing; options by label, ignoring case and spacing", () => {
    expect(parseValue(def('number'), 'twelve')).toBeUndefined();
    expect(parseValue(def('number'), '')).toBeUndefined();
    expect(parseValue(def('duration'), 'soon')).toBeUndefined();
    expect(parseValue(def('date'), '2026-02-31')).toBeUndefined();
    expect(parseValue(def('select'), '  very   LOW ')).toBe('o2');
    expect(parseValue(def('multi_select'), 'High, nope')).toBeUndefined();
    expect(parseValue(def('text'), '  as typed ')).toBe('  as typed '); // review F3: text keeps its spaces
    expect(formatValue(def('multi_select'), 'o1')).toBe('High'); // review F1: one id, as a rule holds it
  });

  it('[PROP-20] [PROP-15] B-121: a multi-select typed back is a list as a box holds it, a label with a comma quoted; shown, labels as they are', () => {
    const p = {
      type: 'multi_select',
      options: [...options, { id: 'o3', label: 'Low, really' }, { id: 'o4', label: '"Quoted"' }],
    };
    for (const v of [['o3'], ['o1', 'o3'], ['o3', 'o4', 'o2']]) {
      expect(parseValue(p, formatValue(p, v, 'edit') ?? ''), v.join()).toEqual(v);
    }
    expect(formatValue(p, ['o1', 'o3'], 'edit')).toBe('High, "Low, really"');
    expect(parseValue(p, '"low,  really", high')).toEqual(['o3', 'o1']); // quoted, then found as any label is: ignoring case and spacing
    expect(parseValue(p, 'Low, really')).toBeUndefined(); // unquoted, two items: "Low" and "really", neither an option
    expect(parseValue(p, '"Low, really')).toBeUndefined(); // an unfinished quote
    expect(formatValue(p, ['o1', 'o3'], 'chip')).toBe('High, Low, really');
    expect(formatValue(p, ['o1', 'o3'])).toBe('High, Low, really'); // a toast, a summary
    expect(formatValue(p, 'o3')).toBe('Low, really'); // review F1 of cfd06fb: a rule's one option, as the rule's box reads it
  });

  it('[PROP-20] a typed number is the filter grammar’s form only: what reads as a number is what `points = …` filters on (Q70, R-130)', () => {
    for (const t of ['12', '-3', '2.5', '0', '007']) expect(parseValue(def('number'), t), t).toBe(Number(t));
    for (const t of ['.5', '1.', '+5', '1e3', '0x10', '0b101', '-', '1.2.3', 'Infinity'])
      expect(parseValue(def('number'), t), t).toBeUndefined();
    const text = fc.stringMatching(/^[-+.0-9eExb]{1,6}$/);
    fc.assert(
      fc.property(text, (t) => {
        const filtered = parseFilter(`points = ${t}`, schema);
        expect(parseValue(def('number'), t), t).toBe(
          filtered.ok && 'field' in filtered.filter ? filtered.filter.value : undefined,
        );
      }),
    );
  });

  it('[UI-13] [PROP-21] a field’s value by its name or key: built-ins and properties alike; a field it doesn’t know, none', () => {
    expect([
      fieldValueText(schema, 'someday', true),
      fieldValueText(schema, 'estimate', 90),
      fieldValueText(schema, 'priority', 'o-p1'),
      fieldValueText(schema, 'status', 'done'),
    ]).toEqual(['yes', '1h 30m', 'P1', 'done']);
    expect(fieldValueText(schema, 'gone', 1)).toBeUndefined();
  });

  it('[UI-75] [UI-13] the chip style: nothing when empty, a yes/no by its name; the edit style: empty is ""', () => {
    expect(formatValue(def('boolean'), true, 'chip')).toBe('Urgent');
    expect(formatValue(def('boolean'), false, 'chip')).toBeNull();
    expect(formatValue(def('multi_select'), [], 'chip')).toBeNull();
    expect(formatValue(def('duration'), 90, 'chip')).toBe('1h 30m');
    expect(formatValue(def('number'), null, 'edit')).toBe('');
    expect(formatValue(def('boolean'), false)).toBe('no');
  });
});

describe('text that is not a value (R-63)', () => {
  it('[PROP-20] each type says so in its words: a duration with its example, a number, and the rest', () => {
    expect(notAValue('duration')).toEqual({ text: 'Not a duration', example: DURATION_EXAMPLE });
    expect([notAValueNote('duration'), notAValueNote('number'), notAValueNote('date')]).toEqual([
      'Not a duration: 15m, 1h 30m…',
      'Not a number',
      'Not a value it can hold',
    ]);
    for (const t of ['text', 'long_text', 'url', 'select', 'multi_select'] as const)
      expect(notAValue(t)).toEqual({ text: 'Not a value it can hold' });
    expect(notAValue('boolean')).toEqual({ text: 'Not yes or no' }); // Q71
  });
});
