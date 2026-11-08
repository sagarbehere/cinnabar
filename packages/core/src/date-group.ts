// [DATA-46] [DATA-47] The one writer of a date's group (ADR 200 decision 2): a date with its time, and for a due date or a
// deadline the zone and instant, built here and nowhere else, so a group is always written whole and consistent.
import { builtinField, DATE_FIELDS, DATE_GROUPS, isIsoDate, isTimeOfDay, type DateField, type DateGroupColumns, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { instantFits, isInstant, isKnownZone, zonedInstant, type Clock } from './clock';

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

/** [DATA-46] The instant the group writer stores for a fixed date with a time and zone kept: none in a zone this device doesn't know. */
export const writtenInstant = (field: DateField, date: IsoDate, time: string, zone: string): string | null => {
  const g: DateGroupColumns = DATE_GROUPS[field];
  return 'at' in g ? (dateGroup(field, date, time, zone)[g.at] as string | null) : null;
};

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
 * [DATA-46] [DATA-50] The group an edit keeps (D105): what reads, and also a fixed time whose instant is missing or unreadable,
 * the repair's case (a device that knows its zone fills it in), so a device that doesn't know the zone keeps the time
 * through any number of edits. An instant that doesn't fit (an older build moved the date alone) means no time.
 */
function keptGroupOf(field: DateField, row: Row): OwnGroup {
  const read = ownGroupOf(field, row);
  return read.time === null ? (missingInstant(field, row) ?? read) : read;
}

/**
 * [DATA-50] "The repair's case" (R-378): a fixed group whose date, time and zone read but whose instant is missing or
 * unreadable, as its date, time and zone; else null. An edit keeps it ([DATA-46]); the repair fills it in when it knows the zone.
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
    const [date, time] = [edits[field], edits[DATE_GROUPS[field].time]];
    if (date === undefined && time === undefined) continue;
    const stored = own ? keptGroupOf(field, own) : { date: null, time: null, zone: null };
    const nextDate = date !== undefined ? date : (stored.date ?? (time ? clock.today() : null));
    Object.assign(out, time === undefined ? dateGroup(field, nextDate, stored.time, stored.zone) : dateGroup(field, nextDate, time, clock.timeZone));
  }
  return out;
}

/**
 * [EXP-11] What an import refuses in a task row's date groups (ADR 200 decision 33): a time that isn't `HH:MM`, one without a
 * date of its own to belong to, and a fixed time with no zone or one this device doesn't know. An instant that doesn't fit is
 * taken (it reads as no time), and so is a missing or unreadable one (the repair fills it in). A time's form is `taskFieldProblem`'s.
 */
export function dateGroupProblems(row: Row): string[] {
  return DATE_FIELDS.flatMap((field) => {
    const g: DateGroupColumns = DATE_GROUPS[field];
    const time = row[g.time];
    if (time === null || time === undefined) return [];
    const word = builtinField(field)?.word ?? field;
    if (!isTimeOfDay(time)) return []; // its form is taskFieldProblem's
    if (!isIsoDate(row[field])) return [`The ${word} time needs its date.`];
    if ('at' in g && (row[g.zone] === null || row[g.zone] === undefined || row[g.zone] === '')) return [`The ${word} time needs its zone.`];
    if ('at' in g && !isKnownZone(row[g.zone])) return [`The ${word} time’s zone “${String(row[g.zone])}” isn’t one this app knows.`];
    return [];
  });
}
