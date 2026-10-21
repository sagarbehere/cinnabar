import { describe, expect, it } from 'vitest';
import { DURATION_EXAMPLE, formatValue, notAValue, notAValueNote, parseValue } from './values';

// R-02, ADR 071: one codec; what it writes, it reads back.

const options = [{ id: 'o1', label: 'High' }, { id: 'o2', label: 'Very low' }];
const def = (type: string) => ({ type, options, name: 'Urgent' });

describe('the value codec', () => {
  it('[PROP-20] [PROP-15] for every type, a value written as text reads back to the same value', () => {
    const values: [string, unknown][] = [
      ['text', 'hello'], ['long_text', 'two\nlines'], ['url', 'https://x.y'], ['number', 3.5], ['number', 0], ['duration', 90], ['duration', 0],
      ['date', '2026-10-11'], ['boolean', true], ['boolean', false], ['select', 'o2'], ['multi_select', ['o1', 'o2']],
    ];
    for (const [type, v] of values) expect(parseValue(def(type), formatValue(def(type), v) ?? ''), `${type} ${String(v)}`).toEqual(v);
  });

  it('[PROP-20] text that isn\'t a value of the type reads as nothing; options by label, ignoring case and spacing', () => {
    expect(parseValue(def('number'), 'twelve')).toBeUndefined();
    expect(parseValue(def('number'), '')).toBeUndefined();
    expect(parseValue(def('duration'), 'soon')).toBeUndefined();
    expect(parseValue(def('date'), '2026-02-31')).toBeUndefined();
    expect(parseValue(def('select'), '  very   LOW ')).toBe('o2');
    expect(parseValue(def('multi_select'), 'High, nope')).toBeUndefined();
    expect(parseValue(def('text'), '  as typed ')).toBe('  as typed '); // review F3: text keeps its spaces
    expect(formatValue(def('multi_select'), 'o1')).toBe('High'); // review F1: one id, as a rule holds it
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
    expect([notAValueNote('duration'), notAValueNote('number'), notAValueNote('date')]).toEqual(['Not a duration: 15m, 1h 30m…', 'Not a number', 'Not a value it can hold']);
    for (const t of ['text', 'long_text', 'url', 'select', 'multi_select'] as const) expect(notAValue(t)).toEqual({ text: 'Not a value it can hold' });
    expect(notAValue('boolean')).toEqual({ text: 'Not yes or no' }); // Q71
  });
});
