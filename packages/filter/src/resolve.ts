// Value resolution shared by the SQL compiler and the reference evaluator, so both agree exactly.
import { isHourRange, isRelNow, isRelRange, isRelValue, type Condition, type Literal } from './ast';
import { addDays, resolveRelDate, resolveRelRange, type TimeContext } from './dates';
import type { FieldInfo } from './fields';

/** A comparison bound: `>= lo` (inclusive) and/or `< hi` (exclusive). Strings compare lexically. */
export interface Bounds {
  lo?: Literal;
  hi?: Literal;
}

/**
 * Resolves a date-valued condition to half-open bounds on the stored column. [FILT-27] ADR 221 decision 5: every value is
 * the days it covers, its first to its last (a date one day, a span many), and each operator compares with those:
 * `<` before the first, `<=` on or before the last, `>` after the last, `>=` on or after the first, `=` and `within` in
 * them, `!=` outside them (the caller's NOT).
 */
export function dateBounds(c: Condition, field: FieldInfo, time: TimeContext): Bounds {
  // Dates compare as YYYY-MM-DD strings; timestamps as UTC instants of day starts in the clock's zone.
  const at = (d: string) => (field.type === 'timestamp' ? time.dayStart(d) : d);
  const [first, last] = daysOf(c, time);
  switch (c.op) {
    case 'eq':
    case 'neq':
    case 'within':
      return { lo: at(first), hi: at(addDays(last, 1)) };
    case 'lt':
      return { hi: at(first) };
    case 'lte':
      return { hi: at(addDays(last, 1)) };
    case 'gt':
      return { lo: at(addDays(last, 1)) };
    case 'gte':
      return { lo: at(first) };
    default:
      throw new Error(`"${c.op}" is not a date comparison`);
  }
}

/** [FILT-27] The first and last day a condition's value covers: a date's own day, a span of days its days. */
function daysOf(c: Condition, time: TimeContext): [string, string] {
  const v = c.value;
  if (!isRelValue(v)) return [v as string, v as string];
  if (isRelNow(v.rel) || (isRelRange(v.rel) && isHourRange(v.rel)))
    throw new Error('Days are needed here; now and spans of hours are compared by nowTests.');
  if (isRelRange(v.rel)) return resolveRelRange(v.rel, time);
  const day = resolveRelDate(v.rel, time);
  return [day, day];
}

/** Position of a select option (0 = highest). Unknown options rank after all known ones. */
export const optionRank = (field: FieldInfo, optionId: Literal): number => {
  const options = field.property?.options ?? [];
  const i = options.findIndex((o) => o.id === optionId);
  return i === -1 ? options.length : i;
};

/** SQLite's lower() only folds ASCII; the evaluator must do the same. */
export const asciiLower = (s: string) => s.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
