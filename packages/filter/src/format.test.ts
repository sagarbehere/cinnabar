import { describe, expect, it } from 'vitest';
import type { Filter } from './ast';
import { formatFilter } from './format';
import { parseFilter } from './parse';
import { schema } from './testing';

describe('a stored filter that names a field the schema doesn’t have (ADR 098)', () => {
  const gone = (f: Filter) => formatFilter(f, schema);

  it('[PROP-18] is written by the field’s stored name with its value as “?”, and never throws', () => {
    expect(
      gone({
        all: [
          { field: 'status', op: 'eq', value: 'open' },
          { field: 'mood', op: 'eq', value: 'xMaybeAnOptionIdx22chr' },
        ],
      }),
    ).toBe('open & mood = ?');
    expect(gone({ field: 'mood', op: 'is_empty' })).toBe('no mood');
    expect(gone({ field: 'mood', op: 'not_empty' })).toBe('has mood');
    expect(gone({ field: 'mood', op: 'has_any', value: ['a', 'b'] })).toBe('mood has_any ?');
    expect(gone({ not: { field: 'mood', op: 'gte', value: 3 } })).toBe('!mood >= ?'); // as any negated comparison is written
  });

  it('[PROP-18] the text doesn’t read, so it can’t be saved until it is fixed', () => {
    const r = parseFilter(gone({ field: 'mood', op: 'eq', value: 'x' }), schema);
    expect(r.ok).toBe(false);
  });
});
