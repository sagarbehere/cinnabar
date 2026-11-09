// [UI-98] [DATA-48] How a date shows to the viewer: the one reader of a date's day and time for display (chips, panes),
// so every place shows a fixed time on the same day and at the same time (ADR 200 decision 8). Editors (the picker, a
// task's own fields in its row) show the stored date and time instead, naming the zone (`ownTimeZoneElsewhere`, D110).
import { DATE_GROUPS, isIsoDate, ownColumn, type DateField, type IsoDate } from '@cinnabar/filter';
import { isKnownZone, localDayTime } from './clock';

/** [DATA-48] A date's day and its time of day there (`HH:MM`, or none): what a sort, the "At a time" section and a chip read of it (R-399). */
export interface DayTime {
  day: IsoDate;
  time: string | null;
}

/** A date as shown: its day, its time of day (`HH:MM`, or none), and where a fixed time was set showing another wall clock. */
export interface ShownDate extends DayTime {
  /** D108: the zone a fixed time was set in, when there the instant is another day or time; null otherwise. */
  elsewhere: { zone: string; day: IsoDate; time: string } | null;
}

/**
 * [UI-98] [DATA-48] A date of a `tasks_v` row (its effective columns, as core reads them) for a viewer in `timeZone`: a fixed
 * time on its instant's local day and time; a floating do time as stored; a date without a time (or a fixed one whose
 * instant doesn't read) on its stored day. Null without a date.
 */
export function shownDate(row: Readonly<Record<string, unknown>>, field: DateField, timeZone: string): ShownDate | null {
  const date = row[field];
  if (typeof date !== 'string' || !isIsoDate(date)) return null;
  const g = DATE_GROUPS[field];
  if (!('at' in g)) {
    const time = row[g.time];
    return { day: date, time: typeof time === 'string' ? time : null, elsewhere: null };
  }
  const at = row[g.at];
  if (typeof at !== 'string') return { day: date, time: null, elsewhere: null };
  const [day, time] = localDayTime(at, timeZone); // the day sorts, groups and the "At a time" section use (R-395), read once with the time
  const zone = row[g.zone];
  if (!isKnownZone(zone) || zone === timeZone) return { day, time, elsewhere: null };
  const [thereDay, thereTime] = localDayTime(at, zone);
  const there = { zone, day: thereDay, time: thereTime };
  return { day, time, elsewhere: there.day === day && there.time === time ? null : there };
}

/**
 * [UI-98] D110: where a task's own fixed time was set, when that isn't the viewer's zone: an editor (the picker's time box,
 * the row's own fields) shows the date and time as stored, which are that zone's, so it names the zone beside them.
 * Null for a floating do time, no own time, the viewer's zone, or a zone this device doesn't know.
 */
export function ownTimeZoneElsewhere(row: Readonly<Record<string, unknown>>, field: DateField, timeZone: string): string | null {
  const g = DATE_GROUPS[field];
  if (!('at' in g) || typeof row[ownColumn(g.time)] !== 'string') return null;
  const zone = row[ownColumn(g.zone)];
  return isKnownZone(zone) && zone !== timeZone ? zone : null;
}
