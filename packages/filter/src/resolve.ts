// Value resolution shared by the SQL compiler and the reference evaluator, so both agree exactly.
import { isHourRange, isRelNow, isRelRange, isRelValue, type Condition, type Literal } from './ast';
import { addDays, resolveRelDate, resolveRelRange, type TimeContext } from './dates';
import type { FieldInfo } from './fields';

/** A comparison bound: `>= lo` (inclusive) and/or `< hi` (exclusive). Strings compare lexically. */
export interface Bounds {
  lo?: Literal;
  hi?: Literal;
}

/** Resolves a date-valued condition to half-open bounds on the stored column. */
export function dateBounds(c: Condition, field: FieldInfo, time: TimeContext): Bounds {
  // Dates compare as YYYY-MM-DD strings; timestamps as UTC instants of day starts in the clock's zone.
  const at = (d: string) => (field.type === 'timestamp' ? time.dayStart(d) : d);
  const day = (): string => {
    const v = c.value;
    if (!isRelValue(v)) return v as string;
    if (isRelNow(v.rel) || isRelRange(v.rel))
      throw new Error('A day is needed here; now and spans are compared by nowTests.');
    return resolveRelDate(v.rel, time);
  };
  switch (c.op) {
    case 'eq':
    case 'neq': {
      const d = day();
      return { lo: at(d), hi: at(addDays(d, 1)) };
    }
    case 'lt':
      return { hi: at(day()) };
    case 'lte':
      return { hi: at(addDays(day(), 1)) };
    case 'gt':
      return { lo: at(addDays(day(), 1)) };
    case 'gte':
      return { lo: at(day()) };
    case 'within': {
      const v = c.value;
      if (!isRelValue(v) || !isRelRange(v.rel) || isHourRange(v.rel))
        throw new Error('"within" needs a range of days here');
      const [start, end] = resolveRelRange(v.rel, time);
      return { lo: at(start), hi: at(addDays(end, 1)) };
    }
    default:
      throw new Error(`"${c.op}" is not a date comparison`);
  }
}

/** Position of a select option (0 = highest). Unknown options rank after all known ones. */
export const optionRank = (field: FieldInfo, optionId: Literal): number => {
  const options = field.property?.options ?? [];
  const i = options.findIndex((o) => o.id === optionId);
  return i === -1 ? options.length : i;
};

/** SQLite's lower() only folds ASCII; the evaluator must do the same. */
export const asciiLower = (s: string) => s.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
