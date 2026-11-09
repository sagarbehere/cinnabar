// [VIEW-11] [UI-101] [DATA-48] What a view's field sort and date grouping read from each `tasks_v` row, and how sort values compare.
// A built-in date sorts by the day and time it shows on (`shownDate`), so a sort, a group and a chip agree on a fixed time's day.
import { DATE_GROUPS, findField, instantColumnOf, isDateField, ordinal, quoteIdent, rankColumn, type DateField, type IsoDate } from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { viewedDay } from './clock';
import { CoreError } from './context';
import { shownDate } from './shown-date';

/** A built-in date's sort value: the day it shows on and its time there, or none. */
interface DaySortValue {
  day: IsoDate;
  time: string | null;
}
export type SortValue = SqlValue | DaySortValue;

type FieldContext = Parameters<typeof findField>[0];

/** The columns a grouping by a built-in date reads: its value and, for a fixed time, its instant. */
export function groupColumns(field: DateField): string {
  const at = instantColumnOf(field);
  return `, ${quoteIdent(field)} AS group_value${at === undefined ? '' : `, ${quoteIdent(at)} AS group_at`}`;
}

/** [DATA-48] A row's group: a fixed time's local day, else the date as stored. */
export const groupValueOf = (r: Row, timeZone: string): string | null =>
  typeof r.group_at === 'string' ? viewedDay(r.group_value as IsoDate, r.group_at, timeZone) : ((r.group_value as string | null) ?? null);

/**
 * A view's sort fields as a query reads them: the columns, as `s<i>` (a select's option rank; a built-in date with its time,
 * `s<i>_time`, and a fixed time's instant, `s<i>_at`; else the value), and each row's values in `timeZone` ([UI-101]).
 */
export function sortReader(schema: FieldContext, sortFields: readonly string[]): { columns: string; valuesOf: (r: Row, timeZone: string) => SortValue[] } {
  const fields = sortFields.map((f) => {
    const field = findField(schema, f);
    if (!field) throw new CoreError(`Unknown sort field "${f}".`);
    return field;
  });
  const columns = fields.map((field, i) => {
    if (!isDateField(field.name)) return `, ${quoteIdent(field.type === 'select' ? rankColumn(field.name) : field.name)} AS s${i}`;
    const g = DATE_GROUPS[field.name];
    return `, ${quoteIdent(field.name)} AS s${i}, ${quoteIdent(g.time)} AS s${i}_time${'at' in g ? `, ${quoteIdent(g.at)} AS s${i}_at` : ''}`;
  }).join('');
  const valuesOf = (r: Row, timeZone: string): SortValue[] => fields.map(({ name }, i) => {
    if (!isDateField(name)) return r[`s${i}`] ?? null;
    const g: { time: string; at?: string } = DATE_GROUPS[name];
    const row = { [name]: r[`s${i}`], [g.time]: r[`s${i}_time`], ...(g.at ? { [g.at]: r[`s${i}_at`] } : {}) };
    const shown = shownDate(row, name, timeZone);
    return shown && { day: shown.day, time: shown.time };
  });
  return { columns, valuesOf };
}

const isDay = (v: SortValue): v is DaySortValue => typeof v === 'object' && v !== null;

/**
 * [VIEW-11] [UI-101] Two values of one sort field: empty last; a built-in date by its day in the sort's direction, then on the
 * same day timed before untimed, earliest first whatever the direction (D113); 0 on a tie.
 */
export function compareSortValues(x: SortValue, y: SortValue, dir: 'asc' | 'desc'): number {
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  const sign = dir === 'desc' ? -1 : 1;
  if (!isDay(x) || !isDay(y)) return x === y ? 0 : ordinal(x as string | number, y as string | number) * sign;
  if (x.day !== y.day) return ordinal(x.day, y.day) * sign;
  if (x.time === y.time) return 0;
  if (x.time === null || y.time === null) return x.time === null ? 1 : -1;
  return ordinal(x.time, y.time);
}
