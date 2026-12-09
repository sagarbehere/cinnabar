// [DATA-03] The clock (ADR 073): the only source of now, today, the time zone and the instant a day
// starts. Everything else gets time from it, so a clock for another zone (the agent's home zone,
// ADR 035) changes every reader at once, and nothing reads the host's zone behind its back.
import { MINUTE_MS, minuteStart, type IsoDate, type TimeContext } from '@cinnabar/filter';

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
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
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

/** [UI-98] How times of day are shown: the synced setting `time_format`'s two values (ADR 200 decision 8). */
export const TIME_FORMATS = ['24h', '12h'] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];
export const DEFAULT_TIME_FORMAT: TimeFormat = '24h';

/** [UI-98] A time of day (`HH:MM`) as shown: `17:00` in 24-hour; `5:00 pm`, `12:15 am`, `12:00 pm` in 12-hour. The one formatter of times. */
export function formatTime(hhmm: string, format: TimeFormat): string {
  if (format === '24h') return hhmm;
  const [h, m] = [Number(hhmm.slice(0, 2)), hhmm.slice(3, 5)];
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

/** The time of day (`HH:MM`) an instant (ISO 8601) shows in a time zone. Core's alone (R-383): what is shown goes through `formatInstantTime`. */
export const localTimeOfDay = (instant: string, timeZone: string): string =>
  new Date(wallClock(Date.parse(instant), timeZone)).toISOString().slice(11, 16);

/** [DATA-48] [UI-98] The day and time of day (`HH:MM`) an instant shows in a time zone, read from one wall clock (a timed date's per row). */
export function localDayTime(instant: string, timeZone: string): [day: IsoDate, time: string] {
  const iso = new Date(wallClock(Date.parse(instant), timeZone)).toISOString();
  return [iso.slice(0, 10) as IsoDate, iso.slice(11, 16)];
}

/**
 * [FILT-09] [FILT-22] What a filter reads of a clock, at the moment it is asked: today, a day's start, now, and the date and
 * time of day an instant shows in the clock's zone (`YYYY-MM-DD HH:MM`). The one way a filter gets its time (ADR 073).
 */
export const filterTime = (clock: Clock): Omit<TimeContext, 'weekStart'> => ({
  today: clock.today(),
  dayStart: clock.dayStart,
  now: instantMs(clock.now()),
  localDateTime: (instant: string) => localDayTime(instant, clock.timeZone).join(' '),
});

/** [UI-100] An instant (ISO 8601) as epoch ms: the clock's now for the reactive minute. */
export const instantMs = (instant: string): number => Date.parse(instant);

/**
 * [DATA-03] [UI-108] ADR 223: a gap between two turns of the minute longer than this, or backwards, is a jump (a wake, the
 * clock set, a page shown after a while hidden), after which the reminders are planned again.
 */
export const CLOCK_JUMP_MS = 2 * 60_000;

/** [DATA-03] [UI-108] ADR 223: whether the clock jumped between the minute's last turn (`seen`) and this one (`now`), both in ms. */
export const clockJumped = (seen: number, now: number): boolean => now < seen || now - seen > CLOCK_JUMP_MS;
/** [UI-100] R-401: the start of an instant's minute (epoch ms) is filter's, the one rule a filter's now reads too. */
export { minuteStart };
/** [UI-99] [UI-100] The start of the minute after an instant's (epoch ms): 09:30:40 → 09:31. */
export const nextMinuteStart = (ms: number): number => minuteStart(ms) + MINUTE_MS;
/** [UI-99] The start of the minute after an instant's (ISO 8601), as epoch ms: 09:30 → 09:31. */
export const minuteAfter = (instant: string): number => nextMinuteStart(Date.parse(instant));

/** [UI-98] An instant's time of day as shown in a time zone, in the time format: the one way ui shows one (R-383). */
export const formatInstantTime = (instant: string, timeZone: string, format: TimeFormat): string =>
  formatTime(localTimeOfDay(instant, timeZone), format);

/**
 * The instant (ISO 8601 UTC) at which a date starts in a time zone: its midnight, by `zonedInstant`'s rule (R-373): the earlier
 * of a midnight that happens twice; in a zone whose clocks skip midnight (00:00 → 01:00), the jump.
 */
export const dayStartIn = (date: IsoDate, timeZone: string): string => zonedInstant(date, '00:00', timeZone);

/** An hour and a day of instants, in milliseconds (a calendar day may be longer or shorter: `dayStartIn`). */
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

/**
 * [DATA-49] The instant a date and time of day (`HH:MM`) name in a zone (ADR 200 decision 5). A time in a spring-forward
 * gap moves forward by the gap; one that happens twice, at a fall-back, is the earlier (Temporal's `compatible`).
 */
export function zonedInstant(date: IsoDate, time: string, timeZone: string): string {
  const local = Date.parse(`${date}T${time}:00.000Z`); // the wall-clock time wanted, read as UTC
  const earlier = local - offset(local - DAY_MS, timeZone); // with the offset in force before any change that day
  const later = local - offset(local + DAY_MS, timeZone); // and with the one after it
  const shows = (ms: number) => wallClock(ms, timeZone) === local;
  if (shows(earlier) && shows(later)) return new Date(Math.min(earlier, later)).toISOString();
  if (shows(later)) return new Date(later).toISOString();
  // Shown by the earlier offset alone, or by neither (a gap): the earlier offset, which lands after the jump.
  return new Date(earlier).toISOString();
}

/** [DATA-50] Whether a stored value is an instant in `toISOString()`'s form, exactly (`2026-11-09T16:00:00.000Z`); a reader refuses any other. */
export function isInstant(v: unknown): v is string {
  if (typeof v !== 'string' || v.length !== 24) return false;
  const ms = Date.parse(v);
  return !Number.isNaN(ms) && new Date(ms).toISOString() === v;
}

/** [DATA-43] A stored timestamp as a reader takes it: the instant, or null for none or one that isn't (R-459, R-479). */
export const instantOrNull = (v: unknown): string | null => (isInstant(v) ? v : null);

/**
 * [DATA-50] Whether an instant fits the date and time it was set with (ADR 200 decisions 6 and 54): from 14 hours before them,
 * read as UTC, to 12 hours after, as zone offsets run from −12 to +14 hours. Whole seconds, as SQL's `unixepoch` compares.
 */
export function instantFits(at: string, date: IsoDate, time: string): boolean {
  const seconds = Math.floor(Date.parse(at) / 1000) - Date.parse(`${date}T${time}:00.000Z`) / 1000;
  return seconds >= -FIT_BEFORE_S && seconds <= FIT_AFTER_S;
}

/** [DATA-50] The fit's window in seconds: an instant from 14 hours before its date and time, read as UTC, to 12 after (SQL's copy reads these). */
export const FIT_BEFORE_S = (14 * HOUR_MS) / 1000;
export const FIT_AFTER_S = (12 * HOUR_MS) / 1000;

/** An IANA zone name's form: `UTC`, `Europe/Stockholm`, `Etc/GMT+12`; never an offset (`+01:00`) or another case (`utc`). */
const IANA_NAME = /^[A-Z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;

/** [DATA-50] Whether this device knows a time zone by its IANA name (a repair never computes an instant in one it doesn't). */
export function isKnownZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || !IANA_NAME.test(timeZone)) return false;
  let known = knownZones.get(timeZone);
  if (known === undefined) knownZones.set(timeZone, (known = readsAsZone(timeZone)));
  return known;
}

/**
 * [DATA-42] Zones IANA renamed that a platform may still list only by the older name (Chromium's and Node's ICU 78 list
 * these 19 so; WebKit lists the current names): the older name → the current one. Both name the same zone everywhere.
 */
export const ZONE_RENAMES: Readonly<Record<string, string>> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Coral_Harbour': 'America/Atikokan',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
};

/** [DATA-42] A zone by its current IANA name: `Asia/Calcutta` → `Asia/Kolkata`; a name not renamed as it is. */
export const currentZoneName = (zone: string): string => ZONE_RENAMES[zone] ?? zone;

/** [DATA-42] [UI-98] Whether two zone names name one zone, by their current names (`Asia/Calcutta` is `Asia/Kolkata`). */
export const sameZone = (a: string, b: string): boolean => currentZoneName(a) === currentZoneName(b);

/** [DATA-42] The zones this device knows, each once by its current name, in the platform's order: the one place they are asked. */
export const deviceZones = (): string[] => [...new Set(Intl.supportedValuesOf('timeZone').map(currentZoneName))];

/** Each name `isKnownZone` was asked, and its answer: a formatter per call cost 270 ms over 10,000 tasks (review F5 of cf0290b). */
const knownZones = new Map<string, boolean>();

function readsAsZone(timeZone: string): boolean {
  try {
    // The platform reads a name in any case and gives back its own spelling: one it spells otherwise only by case isn't the name.
    const resolved = new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
    return resolved === timeZone || resolved.toLowerCase() !== timeZone.toLowerCase(); // an alias (`Etc/UTC`) resolves to another name
  } catch (e) {
    if (e instanceof RangeError) return false; // the platform's word for a zone it doesn't know
    throw e;
  }
}

/** A clock in a time zone; `now` is the system's unless given. */
export function zonedClock(timeZone: string, now: () => string = () => new Date().toISOString()): Clock {
  return { now, timeZone, today: () => localIsoDate(now(), timeZone), dayStart: (d) => dayStartIn(d, timeZone) };
}

/**
 * A value read at most once per run of synchronous code, then again after it (a microtask clears it): for what is costly to
 * read but may change between runs, such as the device's zone, which a per-row loop asks for every row.
 */
export function oncePerRun<T>(read: () => T): () => T {
  let held: { value: T } | undefined;
  return () => {
    if (!held) {
      held = { value: read() };
      queueMicrotask(() => (held = undefined));
    }
    return held.value;
  };
}

/**
 * The host's time zone as it is now: a device that travels changes it while the app runs (Q90). Read once per run of code:
 * each read builds an `Intl.DateTimeFormat` (the sweep of 7114143: Select all at 10,000 tasks read it 30,000 times).
 */
const hostZone = oncePerRun(() => new Intl.DateTimeFormat().resolvedOptions().timeZone);

/**
 * [DATA-03] ADR 073 decision 10: a clock in the device's zone, read afresh in each run of code (once within one, `oncePerRun`),
 * so today, the day start and the zone move together when the device's zone changes. `zone` stands in for the host's in tests.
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
