import { describe, expect, it } from 'vitest';
import { canonicalJson, sameJson } from './json';
import { createTestCore } from './testing';
import { sameValue } from './tx';

describe('JSON compared by value (ADR 126)', () => {
  it('[DATA-09] object key order doesn’t matter, array order does, and keys sort by code unit, never by locale', () => {
    expect(sameJson({ b: 1, a: { d: 2, c: 3 } }, { a: { c: 3, d: 2 }, b: 1 })).toBe(true);
    expect(sameJson([1, 2], [2, 1])).toBe(false);
    expect(sameJson({ n: 1 }, { n: 1.0 })).toBe(true);
    expect(sameJson({ n: 1 }, { n: '1' })).toBe(false);
    expect(canonicalJson({ b: 1, B: 2, a: 3 })).toBe('{"B":2,"a":3,"b":1}');
  });

  it('[DATA-09] a stored column: JSON columns by value, text columns and damaged JSON as text', () => {
    const { storage } = createTestCore();
    const view = (column: string) => ({ storage, table: 'view' as const, column });
    expect(sameValue(view('filter'), '{"op":"eq","field":"x"}', '{"field":"x","op":"eq"}')).toBe(true);
    expect(sameValue(view('name'), '{"op":"eq","field":"x"}', '{"field":"x","op":"eq"}')).toBe(false); // a name that looks like JSON is text
    expect(sameValue(view('filter'), '{nope', '{nope')).toBe(true); // the same damaged text
    expect(sameValue(view('filter'), '{nope', '{ nope')).toBe(false);
    expect(sameValue(view('filter'), null, undefined)).toBe(true);
  });
});
