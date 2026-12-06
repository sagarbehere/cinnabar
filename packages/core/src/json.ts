// One way to compare JSON values (ADR 126): the stored text of a JSON column, and an editor's draft against
// what it opened with, are the same when their values are, whatever the order of object keys. And one way
// to read a stored JSON text that may not be JSON (`parsedJson`, ADR 124).
import { ordinal } from '@cinnabar/filter';

/** A value's JSON in one form: object keys in plain character order (never by locale); array order kept. */
export function canonicalJson(value: unknown): string {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sorted)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => ordinal(a, b))
              .map(([k, x]) => [k, sorted(x)]),
          )
        : v;
  return JSON.stringify(sorted(value));
}

/** Whether two values are the same by value (`canonicalJson`). */
export const sameJson = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);

/**
 * [PROP-18] [EXP-09] What a stored JSON value no reader can use is called, by the column's word: "Its filter isn’t readable.",
 * "Its options aren’t readable." for a plural word (R-151, R-227).
 */
export const unreadableText = (column: string, number: 'one' | 'many' = 'one'): string =>
  `Its ${column} ${number === 'one' ? 'isn’t' : 'aren’t'} readable.`;

/** A stored JSON text as its value, or null when it doesn't parse (ADR 124: a reader that can't use it treats it as absent). */
export function parsedJson(raw: string): { value: unknown } | null {
  try {
    return { value: JSON.parse(raw) as unknown };
  } catch {
    return null;
  }
}

/** [DATA-41] ADR 251: whether a decoded JSON value is a scalar (text, a finite number, a yes/no), as SQL's `json_type` says. */
export const isScalarJson = (v: unknown): v is string | number | boolean =>
  typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));
