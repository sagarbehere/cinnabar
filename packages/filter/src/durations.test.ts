import { asPropId, asPropKey } from './fields';
import { describe, expect, it } from 'vitest';
import { formatDuration, parseDuration } from './durations';
import { parseFilter } from './parse';
import { formatFilter } from './format';

// ADR 071 (Q2): one reader and one writer of durations.

const ctx = { properties: [{ id: asPropId('e'), key: asPropKey('estimate'), type: 'duration' as const }] };

describe('durations', () => {
  it('[PROP-20] [CMD-39] typed anywhere: the short forms and words', () => {
    for (const [text, minutes] of [
      ['15m', 15],
      ['90', 90],
      ['1h', 60],
      ['1h 30m', 90],
      ['1h30', 90],
      ['1h30m', 90],
      ['1 hour', 60],
      ['2 hours', 120],
      ['30 minutes', 30],
      ['1 hour 30 minutes', 90],
      [' 45 MIN ', 45],
    ] as const) {
      expect(parseDuration(text), text).toBe(minutes);
    }
    for (const text of ['', 'soon', '1.5h', '-5m', 'h']) expect(parseDuration(text), text).toBeUndefined();
  });

  it('[FILT-20] in a filter: 45m, 2h, 1h30m, 1h 30m, 1h30 and bare minutes; not words, min/hr, decimals or days', () => {
    const minutes = (text: string) => {
      const r = parseFilter(`estimate < ${text}`, ctx);
      return r.ok ? (r.filter as { value: number }).value : r.error.message;
    };
    for (const [text, n] of [
      ['45m', 45],
      ['2h', 120],
      ['1h30m', 90],
      ['1h 30m', 90],
      ['1h30', 90],
      ['90', 90],
    ] as const)
      expect(minutes(text), text).toBe(n);
    for (const text of ['1hour', '45min', '2hr', '1.5h', '2d'])
      expect(minutes(text), text).toMatch(/needs a duration such as 45m or 1h 30m/);
    // The edges where the grammar's shapes and the reader could drift (ADR 071 review F3).
    expect(minutes('1h  30m')).toBe(90); // more than one space
    expect(parseFilter('estimate < 1h 30', ctx).ok).toBe(false); // a space then minutes needs its m
    const r = parseFilter('estimate < 1h 30m & open', ctx);
    expect(r.ok && r.filter).toEqual({
      all: [
        { field: 'estimate', op: 'lt', value: 90 },
        { field: 'status', op: 'eq', value: 'open' },
      ],
    });
  });

  it('[UI-13] [FILT-05] written 45m, 2h, 1h 30m, and read back to the same minutes, in a filter too', () => {
    expect([15, 60, 90, 45, 120, 0, 125].map(formatDuration)).toEqual([
      '15m',
      '1h',
      '1h 30m',
      '45m',
      '2h',
      '0m',
      '2h 5m',
    ]);
    for (let n = 0; n <= 10_000; n++) expect(parseDuration(formatDuration(n), { words: false })).toBe(n);
    const r = parseFilter('estimate < 1h30m', ctx);
    expect(r.ok && formatFilter(r.filter, ctx)).toBe('estimate < 1h 30m');
  });
});
