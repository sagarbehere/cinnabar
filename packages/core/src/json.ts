// One way to compare JSON values (ADR 126): the stored text of a JSON column, and an editor's draft against
// what it opened with, are the same when their values are, whatever the order of object keys.
import { ordinal } from '@cinnabar/filter';

/** A value's JSON in one form: object keys in plain character order (never by locale); array order kept. */
export function canonicalJson(value: unknown): string {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => ordinal(a, b)).map(([k, x]) => [k, sorted(x)])) : v;
  return JSON.stringify(sorted(value));
}

/** Whether two values are the same by value (`canonicalJson`). */
export const sameJson = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);
