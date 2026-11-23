import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatFilter } from './format';
import { findOption, formatNumber, literalProblem, normalizeTag, parseNumber, tagProblem } from './literals';
import { parseFilter } from './parse';

// R-03, ADR 071: literal and tag syntax have one owner, here.

const noProps = { properties: [] };

describe('tags', () => {
  it('[DATA-38] a tag is one word: no space, comma, bracket, & | ! # or quote', () => {
    expect(tagProblem('work')).toBeNull();
    expect(tagProblem('#Deep-Work')).toBeNull();
    expect(tagProblem('a.b/c:d_é')).toBeNull();
    expect(tagProblem('deep work')).toBe('a space');
    for (const c of [',', '(', ')', '&', '|', '!', '#', '[', ']', '"']) expect(tagProblem(`a${c}b`)).toBe(`“${c}”`);
  });

  it('[DATA-08] normalised: trimmed, without leading #, lower case', () => {
    expect(normalizeTag('  ##Work ')).toBe('work');
    expect(normalizeTag('#')).toBe('');
    expect(normalizeTag('# #')).toBe(''); // found by the property test below (full run of 3dda3c9): "# #" gave " #"
    expect(normalizeTag('#  Deep-Work')).toBe('deep-work');
    for (const t of ['  ##Work ', '# #', '#  a b']) expect(normalizeTag(normalizeTag(t))).toBe(normalizeTag(t)); // idempotent
  });

  it('[DATA-38] a tag is valid exactly when #tag parses to it and formats back the same (the grammar agrees)', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 8 }), (raw) => {
        const t = normalizeTag(raw);
        fc.pre(t !== '');
        const ok = tagProblem(t) === null;
        const r = parseFilter(`#${t}`, noProps);
        const back = r.ok ? formatFilter(r.filter, noProps) : null;
        // [FILT-28] a tag with `*` is valid, refused as `#t*` (no wildcard) and written by its field
        if (ok && t.includes('*')) {
          const written = formatFilter({ field: 'tags', op: 'contains', value: t }, noProps);
          const again = parseFilter(written, noProps);
          expect([r.ok, written.startsWith('tags contains '), again.ok && again.filter]).toEqual([
            false,
            true,
            { field: 'tags', op: 'contains', value: t },
          ]);
          return;
        }
        expect(ok, JSON.stringify(t)).toBe(r.ok && back === `#${t}`);
      }),
      { numRuns: 500 },
    );
  });
});

describe('literals', () => {
  it('[FILT-17] one rule per type: what each needs, or null', () => {
    const options = [{ id: 'o1', label: 'P1' }];
    const cases: [Parameters<typeof literalProblem>[0], unknown, string | null][] = [
      ['text', 'x', null],
      ['text', 3, 'text'],
      ['number', 2.5, null],
      ['number', Number.NaN, 'a number'],
      ['duration', 90, null],
      ['duration', -5, 'a duration such as 45m or 1h 30m'],
      ['duration', 1.5, 'a duration such as 45m or 1h 30m'],
      ['date', '2026-10-11', null],
      ['date', '2026-02-30', 'a date (YYYY-MM-DD)'],
      ['time', '09:30', null],
      ['time', '25:00', 'a time (HH:MM)'],
      ['boolean', true, null],
      ['boolean', 'yes', 'yes or no'],
      ['status', 'open', null],
      ['status', 'cancelled', 'open or done'],
      ['tags', 'work', null],
      ['tags', '#Work', 'a tag, lowercase, without a leading "#"'],
      ['select', 'o1', null],
      ['select', 'P1', 'one of its options'],
    ];
    for (const [type, v, needs] of cases) expect(literalProblem(type, v, options), `${type} ${String(v)}`).toBe(needs);
  });

  it('[PROP-20] an option by its label: exact, else ignoring case and spacing when only one matches', () => {
    const opts = [
      { id: 'a', label: 'High' },
      { id: 'b', label: 'high' },
      { id: 'c', label: 'Very low' },
    ];
    expect(findOption(opts, 'high')?.id).toBe('b'); // exact first
    expect(findOption(opts, 'HIGH')).toBeUndefined(); // two loose matches: ambiguous
    expect(findOption(opts, ' very  LOW ')?.id).toBe('c');
    expect(findOption(opts, 'medium')).toBeUndefined();
  });
});

describe('numbers (Q70, R-130)', () => {
  it('[PROP-20] every number is written in the one form that reads back to it, an exponent written out', () => {
    expect([1e-7, 1e21, -1.5e-10, 123e25, 0.5, -0, 42].map(formatNumber)).toEqual([
      '0.0000001',
      '1000000000000000000000',
      '-0.00000000015',
      '1230000000000000000000000000',
      '0.5',
      '0',
      '42',
    ]);
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (n) => {
        expect(parseNumber(formatNumber(n)), String(n)).toBe(n === 0 ? 0 : n); // -0 reads back as 0
      }),
    );
  });
});
