// [DATA-46] [DATA-47] The one writer of a date's group (ADR 200 decision 2): a date with its time, and for a due date or a
// deadline the zone and instant, built here and nowhere else, so a group is always written whole and consistent.
import {
  addDays,
  builtinField,
  DATE_FIELDS,
  DATE_GROUPS,
  isIsoDate,
  isTimeOfDay,
  type DateField,
  type DateGroupColumns,
  type IsoDate,
} from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { instantFits, isInstant, isKnownZone, localIsoDate, zonedInstant, type Clock } from './clock';

/** [DATA-45] A date whose group is fixed: it has a zone and an instant. */
export type FixedField = { [F in DateField]: 'at' extends keyof (typeof DATE_GROUPS)[F] ? F : never }[DateField];
const isFixed = (f: DateField): f is FixedField => 'at' in DATE_GROUPS[f];
/** [DATA-45] The fixed groups (a due date, a deadline). */
export const FIXED_FIELDS: readonly FixedField[] = DATE_FIELDS.filter(isFixed);

/**
 * [DATA-46] A date's group, every column of it: no date clears the group ([DATA-47]); no time leaves the date alone; a fixed
 * time gets `zone` and its instant, none when this device doesn't know the zone (a device that knows it fills it in:
 * the instant's repair, [DATA-50]). A floating do time has no zone.
 */
export function dateGroup(field: DateField, date: IsoDate | null, time: string | null, zone: string | null): Row {
  const g: DateGroupColumns = DATE_GROUPS[field];
  const timed = date !== null && time !== null;
  const out: Row = { [field]: date, [g.time]: timed ? time : null };
  if ('at' in g) {
    out[g.zone] = timed ? zone : null;
    out[g.at] = timed && isKnownZone(zone) ? zonedInstant(date, time, zone) : null;
  }
  return out;
}

/** [DATA-46] [PROP-27] The instant the group writer stores for a fixed time (a due date's, a deadline's, a date property's) with a time and zone kept: none in a zone this device doesn't know. */
export const writtenInstant = (date: IsoDate, time: string, zone: string): string | null =>
  isKnownZone(zone) ? zonedInstant(date, time, zone) : null;

/** A date's group as read from a stored row, as `tasks_v` reads the task's own ([DATA-43], [DATA-45], [DATA-50]). */
export interface OwnGroup {
  date: IsoDate | null;
  /** Only with its date; a fixed time only when its instant reads and fits. */
  time: string | null;
  zone: string | null;
}

/** [DATA-45] The task's own group of `field` on a stored row, read tolerantly: what doesn't read is none. */
export function ownGroupOf(field: DateField, row: Row): OwnGroup {
  const g: DateGroupColumns = DATE_GROUPS[field];
  const date = isIsoDate(row[field]) ? row[field] : null;
  const time = row[g.time];
  if (date === null || !isTimeOfDay(time)) return { date, time: null, zone: null };
  if (!('at' in g)) return { date, time, zone: null };
  const [zone, at] = [row[g.zone], row[g.at]];
  const reads = typeof zone === 'string' && zone !== '' && isInstant(at) && instantFits(at, date, time);
  return reads ? { date, time, zone } : { date, time: null, zone: null };
}

/**
 * [DATA-46] [DATA-50] The group an edit keeps (D105): what reads, and also a fixed time whose instant is missing (the
 * repair's case: a device that knows its zone fills it in) or unreadable (left by the repair, ADR 251), so a device that doesn't know the zone keeps the time
 * through any number of edits. An instant that doesn't fit (an older build moved the date alone) means no time.
 */
function keptGroupOf(field: DateField, row: Row): OwnGroup {
  const read = ownGroupOf(field, row);
  return read.time === null ? (missingInstant(field, row) ?? read) : read;
}

/**
 * [DATA-50] "The repair's case" (R-378): a fixed group whose date, time and zone read but whose instant is missing or
 * unreadable, as its date, time and zone; else null. An edit keeps it ([DATA-46]); the repair fills in a missing one when it knows the zone, never an unreadable one (ADR 251).
 */
export function missingInstant(field: DateField, row: Row): { date: IsoDate; time: string; zone: string } | null {
  const g: DateGroupColumns = DATE_GROUPS[field];
  if (!('at' in g)) return null;
  const [date, time, zone] = [row[field], row[g.time], row[g.zone]];
  const readable = isIsoDate(date) && isTimeOfDay(time) && typeof zone === 'string' && zone !== '';
  return readable && !isInstant(row[g.at]) ? { date, time, zone } : null;
}

/** The time fields an edit may set alongside the dates: each date's time of day. */
export type TimeField = DateGroupColumns['time'];
export const TIME_FIELDS: readonly TimeField[] = DATE_FIELDS.map((f): TimeField => DATE_GROUPS[f].time);
/** [DATA-45] Whether a field is a date's time of day: the one check (R-385). */
export const isTimeField = (f: string): f is TimeField => (TIME_FIELDS as readonly string[]).includes(f);

/** Edits of dates and times as a patch states them: a date alone keeps the task's own time; a time is set now, in the clock's zone. */
export type DateEdits = Partial<Record<DateField, IsoDate | null>> & Partial<Record<TimeField, string | null>>;

/**
 * [DATA-46] [DATA-47] The groups an edit writes on one task (`own`: its stored row; null for a new task), every column of each
 * group it touches. A date alone keeps the time as read and its stored zone; a time typed or picked takes the clock's zone,
 * on the task's own date, else today's; a cleared date clears its group.
 */
export function editedGroups(edits: DateEdits, own: Row | null, clock: Pick<Clock, 'today' | 'timeZone'>): Row {
  const out: Row = {};
  for (const field of DATE_FIELDS) {
    const edit = { date: edits[field], time: edits[DATE_GROUPS[field].time] };
    if (edit.date === undefined && edit.time === undefined) continue;
    const next = editedGroup(edit, own ? keptGroupOf(field, own) : NO_GROUP, clock);
    Object.assign(out, dateGroup(field, next.date, next.time, next.zone));
  }
  return out;
}

/** [DATA-54] Today where a series' anchor was set: in its zone when it is a time set in one this device knows, else here. */
export function anchorToday(zone: string | null, clock: Pick<Clock, 'now' | 'today'>): IsoDate {
  return zone !== null && isKnownZone(zone) ? localIsoDate(clock.now(), zone) : clock.today();
}

/** [DATA-17] [DATA-53] [DATA-56] The date groups of `row` with each own date moved `step` days, each group's time and zone kept. */
export function shiftedDates(row: Row, step: number, clock: Pick<Clock, 'now' | 'today' | 'timeZone'>): Row {
  const edits: DateEdits = {};
  for (const field of DATE_FIELDS) {
    const own: IsoDate | null = ownGroupOf(field, row).date;
    if (own !== null) edits[field] = addDays(own, step);
  }
  return editedGroups(edits, row, clock);
}

const NO_GROUP: OwnGroup = { date: null, time: null, zone: null };

/** [DATA-46] [DATA-47] [PROP-27] An edit of one date, as a patch or a pick states it: a date, a time, or both (undefined: not edited). */
export interface DateEdit {
  date?: IsoDate | null | undefined;
  time?: string | null | undefined;
}

/** [PROP-27] An edit of a date property's value, set on each task from its own value (D123): `dateEditValue({ time: '17:00' })`. */
export interface DateEditValue {
  dateEdit: DateEdit;
}
export const dateEditValue = (dateEdit: DateEdit): DateEditValue => ({ dateEdit });
export const isDateEditValue = (v: unknown): v is DateEditValue =>
  typeof v === 'object' && v !== null && 'dateEdit' in v;

/**
 * [DATA-46] [DATA-47] What an edit makes of a date's group as kept (`stored`), the rule for a task's dates and a date
 * property's alike: a date alone keeps the time and zone; a time typed or picked takes the clock's zone, on the stored
 * date, else today's; a cleared date clears the group.
 */
function editedGroup(edit: DateEdit, stored: OwnGroup, clock: Pick<Clock, 'today' | 'timeZone'>): OwnGroup {
  const date = edit.date !== undefined ? edit.date : (stored.date ?? (edit.time ? clock.today() : null));
  if (date === null) return NO_GROUP;
  return edit.time === undefined
    ? { date, time: stored.time, zone: stored.zone }
    : { date, time: edit.time, zone: edit.time === null ? null : clock.timeZone };
}

/**
 * [PROP-27] A date property's value as stored (ADR 200 decision 16): its date alone, or with a time `{ date, time, zone, at }`,
 * fixed like a deadline's. Made only by `dateValue`; read by `dateValueGroup`.
 */
export type DateValue = IsoDate | { date: IsoDate; time: string; zone: string; at?: string };
/** ADR 250 decision 11: the keys of a timed date value, as `dateValue` writes it (it writes no other). */
export const DATE_VALUE_KEYS = ['date', 'time', 'zone', 'at'] as const satisfies readonly (keyof Exclude<
  DateValue,
  IsoDate
>)[];

/**
 * [PROP-27] [DATA-46] The one writer of a date property's value: no date is none; a date without a time (or a zone) is the date
 * alone; a time gets its zone and instant, none when this device doesn't know the zone (D123: read as no time, kept for a device
 * that knows it).
 */
export function dateValue(date: IsoDate | null, time: string | null, zone: string | null): DateValue | null {
  if (date === null) return null;
  if (time === null || zone === null) return date;
  return isKnownZone(zone) ? { date, time, zone, at: zonedInstant(date, time, zone) } : { date, time, zone };
}

/** The parts of a stored timed value of a date property, each as stored (unknown). */
const partsOf = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/**
 * [PROP-27] [DATA-50] A date property's stored value read as its group, as `tasks_v` reads it: a date string, or a timed value
 * whose time reads only with a real date, a zone and an instant in `toISOString()`'s form that fits; anything else none.
 */
export function dateValueGroup(v: unknown): OwnGroup {
  if (isIsoDate(v)) return { date: v, time: null, zone: null };
  const o = partsOf(v);
  if (!o || !isIsoDate(o.date)) return NO_GROUP;
  const { date, time, zone, at } = o;
  const reads =
    isTimeOfDay(time) && typeof zone === 'string' && zone !== '' && isInstant(at) && instantFits(at, date, time);
  return reads ? { date, time, zone } : { date, time: null, zone: null };
}

/** [PROP-27] A date property's stored value as `tasks_v`'s column reads it: a string as it is, a timed value's date (ADR 200 decision 56). */
export function propertyDate(v: unknown): unknown {
  if (typeof v === 'string') return v;
  const date = partsOf(v)?.date;
  return typeof date === 'string' ? date : null;
}

/** [DATA-50] D123: the group an edit of a date property keeps, as `keptGroupOf` a task's: what reads, or a time and zone with no instant. */
function keptValueGroup(v: unknown): OwnGroup {
  const read = dateValueGroup(v);
  const o = partsOf(v);
  if (read.time !== null || !o || read.date === null) return read;
  return isTimeOfDay(o.time) && typeof o.zone === 'string' && o.zone !== '' && !isInstant(o.at)
    ? { date: read.date, time: o.time, zone: o.zone }
    : read;
}

/** [PROP-27] D123: an edit of a date property's value on one task, from its own stored value (`own`, as read; none: undefined). */
export function editedDateValue(
  edit: DateEdit,
  own: unknown,
  clock: Pick<Clock, 'today' | 'timeZone'>,
): DateValue | null {
  const next = editedGroup(edit, keptValueGroup(own), clock);
  return dateValue(next.date, next.time, next.zone);
}

/**
 * [PROP-27] [EXP-11] What a write or an import refuses in a date property's value with a time: the parts it must have, a time
 * that isn't `HH:MM`, a zone missing (other keys, a newer build's, are kept, as the reader keeps them); an instant that doesn't fit, or none, is taken (it reads as no time). A zone this device
 * doesn't know is the import's to refuse (`unknownZoneProblem`): an edit keeps one (D123). Null for a value in that form that
 * passes, undefined for a value not in it (a date string's check is the filter's `literalProblem`).
 */
export function timedValueProblem(v: unknown): string | null | undefined {
  const o = partsOf(v);
  if (!o) return undefined;
  if (!isIsoDate(o.date)) return 'a date (YYYY-MM-DD), with a time (HH:MM) and its zone';
  if (!isTimeOfDay(o.time)) return 'a time of day (HH:MM) with its date';
  if (typeof o.zone !== 'string' || o.zone === '') return 'its time’s zone';
  return o.at === undefined || typeof o.at === 'string' ? null : 'its instant as text';
}

/** [PROP-27] [EXP-11] What an import refuses beyond the write's check: a timed value's zone this app doesn't know by its IANA name. */
export function unknownZoneProblem(v: unknown): string | null {
  const zone = partsOf(v)?.zone;
  return typeof zone === 'string' && zone !== '' && !isKnownZone(zone) ? `a zone this app knows, not “${zone}”` : null;
}

/**
 * [EXP-11] What an import refuses in a task row's date groups (ADR 200 decision 33): a time that isn't `HH:MM`, one without a
 * date of its own to belong to, and a fixed time with no zone or one this device doesn't know. An instant that doesn't fit is
 * taken (it reads as no time), and so is a missing or unreadable one (the repair fills in a missing one; an unreadable one reads as no time until an edit, ADR 251). A time's form is `taskFieldProblem`'s.
 */
export function dateGroupProblems(row: Row): string[] {
  return DATE_FIELDS.flatMap((field) => {
    const g: DateGroupColumns = DATE_GROUPS[field];
    const time = row[g.time];
    if (time === null || time === undefined) return [];
    const word = builtinField(field)?.word ?? field;
    if (!isTimeOfDay(time)) return []; // its form is taskFieldProblem's
    if (!isIsoDate(row[field])) return [`The ${word} time needs its date.`];
    if ('at' in g && (row[g.zone] === null || row[g.zone] === undefined || row[g.zone] === ''))
      return [`The ${word} time needs its zone.`];
    if ('at' in g && !isKnownZone(row[g.zone]))
      return [`The ${word} time’s zone “${String(row[g.zone])}” isn’t one this app knows.`];
    return [];
  });
}
