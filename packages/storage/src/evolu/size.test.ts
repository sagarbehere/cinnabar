import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SqlValue } from '../adapter';
import { changeBytes, changeBytesAtMost, changeOverLimit, MAX_CHANGE_BYTES, syncBytes } from './size';

/** A stored value of every form the encoder treats apart: text, JSON text (which it packs as MessagePack), times, ids, numbers. */
const value: fc.Arbitrary<SqlValue> = fc.oneof(
  fc.constant(null),
  fc.string({ unit: 'binary', maxLength: 400 }),
  fc.string({ unit: fc.constant('€'), minLength: 100, maxLength: 400 }), // three bytes a unit: the dearest text
  fc.jsonValue({ maxDepth: 4 }).map((v) => JSON.stringify(v)),
  fc
    .array(fc.string({ unit: fc.constantFrom('€', 'a'), maxLength: 40 }), { maxLength: 20 })
    .map((v) => JSON.stringify(v)),
  fc
    .array(fc.oneof(fc.double({ noNaN: true, noDefaultInfinity: true }), fc.constantFrom(1.5, 0.1, -2.5)), {
      maxLength: 200,
    })
    .map((v) => JSON.stringify(v)),
  fc.date({ noInvalidDate: true }).map((d) => d.toISOString()),
  fc.stringMatching(/^[A-Za-z0-9_-]{22}$/),
  fc.integer(),
  fc.double({ noNaN: true, noDefaultInfinity: true }),
);

describe('the size of a change, as sync measures it (B-52)', () => {
  it('[SYNC-02] the bound is never below what the encoder writes, for any row', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string({ minLength: 1, maxLength: 12 }), value, { maxKeys: 12 }), (values) => {
        expect(changeBytesAtMost('task_prop', values)).toBeGreaterThanOrEqual(changeBytes('task_prop', values));
      }),
      { numRuns: 2000 },
    );
  });

  it('[SYNC-02] the bound holds for the dearest forms: three-byte text, and JSON floats packed as nine bytes', () => {
    for (const values of [
      { notes: '€'.repeat(5_000) },
      { value: JSON.stringify(Array.from({ length: 2_000 }, () => 1.5)) },
    ]) {
      expect(changeBytesAtMost('task', values)).toBeGreaterThanOrEqual(changeBytes('task', values));
    }
  });

  it('[SYNC-02] a change over the limit is measured exactly; one within it, or near it and within, is not refused', () => {
    expect(changeOverLimit('task', { notes: '!'.repeat(700_000) })).toBe(
      changeBytes('task', { notes: '!'.repeat(700_000) }),
    );
    expect(changeOverLimit('task', { notes: 'x'.repeat(200_000) })).toBeNull(); // past the bound, within the limit: encoded, then let through
    expect(changeBytes('task', { notes: 'x'.repeat(200_000) })).toBeLessThan(MAX_CHANGE_BYTES);
    expect(changeOverLimit('task', { title: 'Plan trip' })).toBeNull();
  });
});

describe('[AGENT-45] the bytes synced ops take', () => {
  it('[AGENT-45] are each op’s change as sync encodes it, summed; none for no ops', () => {
    const ops = [
      {
        type: 'upsert' as const,
        table: 'task' as const,
        id: 'a',
        values: { title: 'Plan the offsite', notes: 'Book a room' },
      },
      { type: 'update' as const, table: 'view' as const, id: 'b', values: { name: 'Errands' } },
    ];
    expect(syncBytes(ops)).toBe(changeBytes('task', ops[0]!.values) + changeBytes('view', ops[1]!.values));
    expect(syncBytes([])).toBe(0);
  });
});
