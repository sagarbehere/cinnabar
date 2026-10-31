// [DATA-03] The clock (ADR 073): the only source of now, today, the time zone and the instant a day
// starts. Everything else gets time from it, so a clock for another zone (the agent's home zone,
// ADR 035) changes every reader at once, and nothing reads the host's zone behind its back.
import type { IsoDate } from '@cinnabar/filter';

export interface Clock {
  /** Current instant, ISO 8601 UTC. */
  now: () => string;
  /** Today in the clock's time zone ([DATA-03]). */
  today: () => IsoDate;
  /** IANA time zone, e.g. `Asia/Kolkata`: the device's own as it is now (ADR 073 decision 10), or the clock's fixed one. */
  readonly timeZone: string;
  /** The instant (ISO 8601 UTC) at which a date starts in the clock's zone. */
  dayStart: (date: IsoDate) => string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The zone's wall-clock time at an instant (whole seconds), as milliseconds read as if it were UTC. */
function wallClock(ms: number, timeZone: string): number {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    formatters.set(timeZone, f);
  }
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year as number, (p.month as number) - 1, p.day, p.hour, p.minute, p.second);
}

/** How far the zone's wall clock is ahead of UTC at an instant, in milliseconds. */
const offset = (ms: number, timeZone: string) => wallClock(ms, timeZone) - Math.floor(ms / 1000) * 1000;

/** The date an instant (ISO 8601) falls on in a time zone. */
export const localIsoDate = (instant: string, timeZone: string): IsoDate =>
  new Date(wallClock(Date.parse(instant), timeZone)).toISOString().slice(0, 10);

/** The time of day (`HH:MM`) an instant (ISO 8601) shows in a time zone. */
export const localTimeOfDay = (instant: string, timeZone: string): string =>
  new Date(wallClock(Date.parse(instant), timeZone)).toISOString().slice(11, 16);

/** The instant (ISO 8601 UTC) at which a date starts in a time zone. */
export function dayStartIn(date: IsoDate, timeZone: string): string {
  const midnight = Date.parse(`${date}T00:00:00.000Z`); // the wall-clock time wanted, read as UTC
  const first = midnight - offset(midnight, timeZone);
  const second = midnight - offset(first, timeZone); // again, for a day whose offset changes near midnight
  if (wallClock(second, timeZone) === midnight) return new Date(second).toISOString();
  if (wallClock(first, timeZone) === midnight) return new Date(first).toISOString();
  // A zone whose clocks skip midnight (00:00 → 01:00) has no 00:00 that day: it starts at the jump.
  return new Date(Math.max(first, second)).toISOString();
}

/** A clock in a time zone; `now` is the system's unless given. */
export function zonedClock(timeZone: string, now: () => string = () => new Date().toISOString()): Clock {
  return { now, timeZone, today: () => localIsoDate(now(), timeZone), dayStart: (d) => dayStartIn(d, timeZone) };
}

/** The host's time zone as it is now: a device that travels changes it while the app runs (Q90). */
const hostZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * [DATA-03] ADR 073 decision 10: a clock in the device's zone, read each time it is asked, so today, the day start
 * and the zone move together when the device's zone changes. `zone` stands in for the host's in tests.
 */
export function deviceClock(zone: () => string = hostZone, now: () => string = () => new Date().toISOString()): Clock {
  return {
    now,
    get timeZone() {
      return zone();
    },
    today: () => localIsoDate(now(), zone()),
    dayStart: (d) => dayStartIn(d, zone()),
  };
}

/** The device's clock, in the device's zone. */
export const systemClock: Clock = deviceClock();

/** Milliseconds from instant `from` to instant `to` (ISO 8601); NaN when either doesn't read as one. */
export const msBetween = (from: string, to: string): number => Date.parse(to) - Date.parse(from);

/** [DATA-03] What changes when a new day begins for a clock: its date, or its zone (ADR 073 decision 10). */
export const dayOf = (clock: Clock): string => `${clock.today()} ${clock.timeZone}`;

/**
 * A clock moved to another day (dev and E2E, `?today=`; ADR 073): today is that day, and now is
 * that day at the current time of day, still advancing, so new tasks are created on it and in order.
 */
export function clockOnDay(today: IsoDate, base: Clock = systemClock): Clock {
  // Fixed when built, so now advances in order; a later change of the base's zone moves it by the zones' difference.
  const shift = Date.parse(base.dayStart(today)) - Date.parse(base.dayStart(base.today()));
  return {
    now: () => new Date(Date.parse(base.now()) + shift).toISOString(),
    today: () => today,
    get timeZone() {
      return base.timeZone; // read through, never copied: the device's may change
    },
    dayStart: (d) => base.dayStart(d),
  };
}
