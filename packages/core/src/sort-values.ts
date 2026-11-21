// [VIEW-11] [UI-101] [DATA-48] [VIEW-18] What a view's field sort and grouping (a date's, or a choice property's, ADR 212) read from each `tasks_v` row, and how sort values compare.
// A built-in date sorts by the day and time it shows on (`shownDate`), so a sort, a group and a chip agree on a fixed time's day.
import {
  DATE_GROUPS,
  findField,
  ordinal,
  propertyDateGroup,
  quoteIdent,
  rankColumn,
  type DateField,
  type PropKey,
} from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { CoreError } from './context';
import { shownDate, shownFieldOf, type DayTime } from './shown-date';

/** A sort value: a built-in date's day and time as shown (`DayTime`), or the column's value. */
export type SortValue = SqlValue | DayTime;

type FieldContext = Parameters<typeof findField>[0];

/**
 * [VIEW-18] ADR 212's amendment, point 10: the groups' order. `dir`: the options top to bottom, or dates earliest first
 * (`asc`, the default), or the other way; `empty`: where "No value" goes (a date's first, a property's last, by default:
 * `fullGroupOrder`). Absent means the default; a stored value this version can't read is read as absent.
 */
export interface GroupOrder {
  dir?: 'asc' | 'desc';
  empty?: 'first' | 'last';
}

/**
 * [VIEW-18] What a list's layout groups by (`listGroupingOf`): a date (its rows' groups are days), or a choice property
 * (its rows' groups are option ids), with the property's option ids, highest first; and the groups' order.
 */
export type ListGrouping = ({ date: DateField } | { property: PropKey; options: readonly string[] }) & GroupOrder;

/**
 * The columns a grouping reads: a built-in date's value and, for a fixed time, its instant; a choice property's option
 * id as the task holds or inherits it (`tasks_v`'s column, [PROP-17]).
 */
export function groupColumns(grouping: ListGrouping): string {
  if ('property' in grouping) return `, ${quoteIdent(grouping.property)} AS group_value`;
  const g: { time: string; at?: string } = DATE_GROUPS[grouping.date];
  const at = g.at;
  return `, ${quoteIdent(grouping.date)} AS group_value${at === undefined ? '' : `, ${quoteIdent(at)} AS group_at`}`;
}

/**
 * [DATA-48] [VIEW-18] How to read a row's group: the day its date shows on (`shownDate`, as its sort and chip read it,
 * R-395); a choice property's option id, none when it names no option the property still has (deleted elsewhere,
 * ADR 212; a Set, read once a row, ADR 186); else none.
 */
export function groupReader(grouping: ListGrouping): (r: Row, timeZone: string) => string | null {
  if ('property' in grouping) {
    const known = new Set(grouping.options); // `knownOptionIds`, made once by `listGroupingOf` (review F1 of 23988b4)
    return (r) => (typeof r.group_value === 'string' && known.has(r.group_value) ? r.group_value : null);
  }
  return (r, timeZone) => {
    const field = grouping.date;
    const { at }: { time: string; at?: string } = DATE_GROUPS[field];
    return (
      // arch-exception(date-group-write): a row rebuilt from the query's columns for `shownDate` to read, never written (R-473)
      shownDate({ [field]: r.group_value, ...(at === undefined ? {} : { [at]: r.group_at }) }, field, timeZone)?.day ??
      null
    );
  };
}

/**
 * A view's sort fields as a query reads them: the columns, as `s<i>` (a select's option rank; a built-in date with its time,
 * `s<i>_time`, and a fixed time's instant, `s<i>_at`; else the value), and each row's values in `timeZone` ([UI-101]).
 */
export function sortReader(
  schema: FieldContext,
  sortFields: readonly string[],
): { columns: string; valuesOf: (r: Row, timeZone: string) => SortValue[] } {
  const fields = sortFields.map((f) => {
    const field = findField(schema, f);
    if (!field) throw new CoreError(`Unknown sort field "${f}".`);
    return field;
  });
  // [PROP-27] a date property sorts as a built-in date: by the day and time it shows on
  const dates = fields.map((field) => shownFieldOf(field));
  const groups = dates.map((d) =>
    d === undefined ? undefined : typeof d === 'string' ? DATE_GROUPS[d] : propertyDateGroup(d.property),
  );
  const columns = fields
    .map((field, i) => {
      const g: { time: string; at?: string } | undefined = groups[i];
      if (!g) return `, ${quoteIdent(field.type === 'select' ? rankColumn(field.name) : field.name)} AS s${i}`;
      return `, ${quoteIdent(field.name)} AS s${i}, ${quoteIdent(g.time)} AS s${i}_time${g.at ? `, ${quoteIdent(g.at)} AS s${i}_at` : ''}`;
    })
    .join('');
  const valuesOf = (r: Row, timeZone: string): SortValue[] =>
    fields.map(({ name }, i) => {
      const [d, g]: [(typeof dates)[number], { time: string; at?: string } | undefined] = [dates[i], groups[i]];
      if (!d || !g) return r[`s${i}`] ?? null;
      // arch-exception(date-group-write): a row rebuilt from the query's aliases for `shownDate` to read, never written (R-473)
      const row = { [name]: r[`s${i}`], [g.time]: r[`s${i}_time`], ...(g.at ? { [g.at]: r[`s${i}_at`] } : {}) };
      const shown = shownDate(row, d, timeZone);
      return shown && { day: shown.day, time: shown.time };
    });
  return { columns, valuesOf };
}

/** Whether a sort value is a built-in date's day and time (R-399: a guard, not a cast). */
export const isDay = (v: SortValue | undefined): v is DayTime => typeof v === 'object' && v !== null;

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
