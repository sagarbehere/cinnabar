import fc from 'fast-check';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import {
  DAY_MS,
  oncePerRun,
  CLOCK_JUMP_MS,
  clockJumped,
  clockOnDay,
  dayOf,
  dayStartIn,
  deviceClock,
  formatTime,
  instantFits,
  isInstant,
  deviceZones,
  isKnownZone,
  ZONE_RENAMES,
  localDayTime,
  localIsoDate,
  localTimeOfDay,
  minuteAfter,
  minuteStart,
  nextMinuteStart,
  zonedClock,
  zonedInstant,
  type Clock,
} from './clock';
import type { CoreOptions } from './context';
import { shownDate } from './shown-date';

describe('the clock (ADR 073)', () => {
  it('[DATA-03] runs under the time zone this test project asked for', () => {
    // The tz projects (vitest.config.ts) set TZ; the clock's results below must not depend on it.
    // Compared by day starts, since ICU may name the zone by an alias (Asia/Calcutta for Asia/Kolkata).
    const host = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    const asked = process.env.TZ;
    if (asked) for (const d of ['2026-01-15', '2026-07-15']) expect(dayStartIn(d, host)).toBe(dayStartIn(d, asked));
  });

  it('[DATA-03] a day starts at midnight in the clock’s zone, whatever the host’s', () => {
    expect(dayStartIn('2026-09-27', 'UTC')).toBe('2026-09-27T00:00:00.000Z');
    expect(dayStartIn('2026-09-27', 'Asia/Kolkata')).toBe('2026-09-26T18:30:00.000Z');
    expect(dayStartIn('2026-09-27', 'America/Los_Angeles')).toBe('2026-09-27T07:00:00.000Z');
    // Daylight saving changes at 2:00 in Los Angeles: the day still starts at midnight, on the right side of it.
    expect(dayStartIn('2026-03-08', 'America/Los_Angeles')).toBe('2026-03-08T08:00:00.000Z');
    expect(dayStartIn('2026-03-09', 'America/Los_Angeles')).toBe('2026-03-09T07:00:00.000Z');
    expect(dayStartIn('2026-11-01', 'America/Los_Angeles')).toBe('2026-11-01T07:00:00.000Z');
    expect(dayStartIn('2026-11-02', 'America/Los_Angeles')).toBe('2026-11-02T08:00:00.000Z');
    // Santiago's clocks go from 00:00 to 01:00 on 6 Sep 2026: that day starts at the jump (04:00 UTC).
    expect(dayStartIn('2026-09-06', 'America/Santiago')).toBe('2026-09-06T04:00:00.000Z');
  });

  it('[DATA-03] an instant falls on the date of the clock’s zone', () => {
    const at = '2026-09-26T20:00:00.000Z';
    expect(localIsoDate(at, 'UTC')).toBe('2026-09-26');
    expect(localIsoDate(at, 'Asia/Kolkata')).toBe('2026-09-27'); // 01:30 the next morning
    expect(localIsoDate(at, 'America/Los_Angeles')).toBe('2026-09-26');
    for (const zone of ['UTC', 'Asia/Kolkata', 'America/Los_Angeles', 'America/Santiago']) {
      for (const date of ['2026-03-08', '2026-09-06', '2026-11-01', '2026-12-31']) {
        expect(localIsoDate(dayStartIn(date, zone), zone), `${date} ${zone}`).toBe(date);
        expect(
          localIsoDate(new Date(Date.parse(dayStartIn(date, zone)) - 1000).toISOString(), zone),
          `${date} ${zone}`,
        ).not.toBe(date);
      }
    }
  });

  it('[DATA-03] an instant shows its time of day in the clock’s zone', () => {
    const at = '2026-09-26T20:00:00.000Z';
    expect(localTimeOfDay(at, 'UTC')).toBe('20:00');
    expect(localTimeOfDay(at, 'Asia/Kolkata')).toBe('01:30'); // half an hour off, and already the next day
    expect(localIsoDate(at, 'Asia/Kolkata')).toBe('2026-09-27');
    expect(localTimeOfDay(at, 'America/Los_Angeles')).toBe('13:00');
    expect(localTimeOfDay('2026-03-08T10:30:00.000Z', 'America/Los_Angeles')).toBe('03:30'); // just after the clocks go forward
    expect(localTimeOfDay('2026-09-26T18:30:00.000Z', 'Asia/Kolkata')).toBe('00:00'); // midnight is 00:00, not 24:00
  });

  it('[DATA-03] today follows now, in the clock’s zone', () => {
    let now = '2026-09-26T18:29:00.000Z';
    const kolkata = zonedClock('Asia/Kolkata', () => now);
    expect(kolkata.today()).toBe('2026-09-26');
    now = '2026-09-26T18:30:00.000Z';
    expect(kolkata.today()).toBe('2026-09-27');
  });

  it('[DATA-03] ?today= moves now to that day at the current time of day, still advancing', () => {
    let now = '2026-10-11T07:15:00.000Z'; // 12:45 in Kolkata
    const day = clockOnDay(
      '2026-09-27',
      zonedClock('Asia/Kolkata', () => now),
    );
    expect(day.today()).toBe('2026-09-27');
    expect(day.now()).toBe('2026-09-27T07:15:00.000Z');
    expect(localIsoDate(day.now(), day.timeZone)).toBe('2026-09-27');
    now = '2026-10-11T07:16:00.000Z';
    expect(day.now()).toBe('2026-09-27T07:16:00.000Z');
  });
});

describe('the device’s clock follows its zone (ADR 073 decision 10, Q90)', () => {
  it('[DATA-03] a device whose zone changes while the app runs gets the new zone’s today, day start and zone, at once', () => {
    let zone = 'Asia/Kolkata';
    const now = '2026-09-26T20:00:00.000Z'; // 01:30 on the 27th in Kolkata, 13:00 on the 26th in Los Angeles
    const clock = deviceClock(
      () => zone,
      () => now,
    );
    expect([clock.today(), clock.timeZone, clock.dayStart('2026-09-27')]).toEqual([
      '2026-09-27',
      'Asia/Kolkata',
      '2026-09-26T18:30:00.000Z',
    ]);
    zone = 'America/Los_Angeles';
    expect([clock.today(), clock.timeZone, clock.dayStart('2026-09-27')]).toEqual([
      '2026-09-26',
      'America/Los_Angeles',
      '2026-09-27T07:00:00.000Z',
    ]);
  });

  it('[DATA-03] a clock moved to another day reads the zone through, never a copy', () => {
    let zone = 'Asia/Kolkata';
    const day = clockOnDay(
      '2026-09-27',
      deviceClock(
        () => zone,
        () => '2026-09-26T20:00:00.000Z',
      ),
    );
    zone = 'UTC';
    expect([day.timeZone, day.dayStart('2026-09-27'), day.today()]).toEqual([
      'UTC',
      '2026-09-27T00:00:00.000Z',
      '2026-09-27',
    ]);
  });

  it('[DATA-03] a new day for the tick is a new date, or a new zone on the same date', () => {
    let zone = 'Europe/Berlin';
    const clock = deviceClock(
      () => zone,
      () => '2026-09-27T10:00:00.000Z',
    );
    const before = dayOf(clock);
    zone = 'Europe/Paris'; // the same date there
    expect(clock.today()).toBe('2026-09-27');
    expect(dayOf(clock)).not.toBe(before);
    expect(dayOf(zonedClock('Asia/Kolkata', () => '2026-09-27T10:00:00.000Z'))).toBe(
      dayOf(zonedClock('Asia/Kolkata', () => '2026-09-27T11:00:00.000Z')),
    );
  });
});

describe('a context’s clock (ADR 128)', () => {
  it('[DATA-03] a context is given its clock: there is no default to the host’s zone, which for the agent is the VPS’s', () => {
    expectTypeOf<Pick<CoreOptions, 'clock'>>().toEqualTypeOf<{ clock: Clock }>(); // required, so a caller that forgets it doesn't compile
  });
});

describe('a time of day in a zone (ADR 200)', () => {
  it('[UI-98] a time shows 24-hour as stored, or 12-hour with am and pm; midnight and noon are 12', () => {
    const cases = [
      ['00:15', '12:15 am'],
      ['09:30', '9:30 am'],
      ['12:00', '12:00 pm'],
      ['13:05', '1:05 pm'],
      ['17:00', '5:00 pm'],
      ['23:59', '11:59 pm'],
    ];
    for (const [hhmm, twelve] of cases) {
      expect(formatTime(hhmm as string, '24h')).toBe(hhmm);
      expect(formatTime(hhmm as string, '12h')).toBe(twelve);
    }
  });

  it('[DATA-48] a fixed time is on its instant’s local day for the viewer; any other date on its stored date (`shownDate`, R-395: the one reader)', () => {
    const at = zonedInstant('2026-11-10', '08:00', 'Asia/Kolkata'); // 02:30 UTC on the 10th
    const day = (row: Record<string, unknown>, zone: string) => shownDate(row, 'due_date', zone)?.day ?? null;
    expect(day({ due_date: '2026-11-10', due_at: at }, 'Asia/Kolkata')).toBe('2026-11-10');
    expect(day({ due_date: '2026-11-10', due_at: at }, 'America/Los_Angeles')).toBe('2026-11-09'); // 18:30 on the 9th
    expect(day({ due_date: '2026-11-10', due_at: at }, 'Pacific/Kiritimati')).toBe('2026-11-10');
    expect(day({ due_date: '2026-11-10', due_at: null }, 'America/Los_Angeles')).toBe('2026-11-10');
    expect(day({ due_date: null, due_at: null }, 'America/Los_Angeles')).toBeNull();
    expect(day({ due_date: 'soon', due_at: at }, 'America/Los_Angeles')).toBeNull(); // a date that isn't one: none, as its sort and group read it
  });

  it('[DATA-48] [UI-98] review F3 of a5bfa30: a fixed time’s day and time are the viewer’s, read together, across midnight and a zone’s offset', () => {
    const at = zonedInstant('2026-11-10', '08:00', 'Asia/Kolkata'); // 02:30 UTC on the 10th
    expect(localDayTime(at, 'Asia/Kolkata')).toEqual(['2026-11-10', '08:00']);
    expect(localDayTime(at, 'America/Los_Angeles')).toEqual(['2026-11-09', '18:30']);
    expect(localDayTime(at, 'Pacific/Kiritimati')).toEqual(['2026-11-10', '16:30']);
    const zones = ['UTC', 'Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Chatham', 'Australia/Lord_Howe'];
    fc.assert(
      fc.property(
        fc.integer({ min: Date.parse('1990-01-01T00:00:00Z'), max: Date.parse('2030-12-31T23:59:59Z') }),
        fc.constantFrom(...zones),
        (ms, zone) => {
          const instant = new Date(ms).toISOString();
          expect(localDayTime(instant, zone)).toEqual([localIsoDate(instant, zone), localTimeOfDay(instant, zone)]);
        },
      ),
    );
  });

  it('[UI-99] [UI-100] a minute starts on the whole minute; the next starts 60 s later, and the one after an instant is the next', () => {
    const at = (iso: string) => Date.parse(iso);
    expect(minuteStart(at('2026-09-27T07:30:40.500Z'))).toBe(at('2026-09-27T07:30:00.000Z'));
    expect(minuteStart(at('2026-09-27T07:30:00.000Z'))).toBe(at('2026-09-27T07:30:00.000Z'));
    expect(nextMinuteStart(at('2026-09-27T07:30:00.000Z'))).toBe(at('2026-09-27T07:31:00.000Z'));
    expect(nextMinuteStart(at('2026-09-27T23:59:59.999Z'))).toBe(at('2026-09-28T00:00:00.000Z'));
    expect(minuteAfter('2026-09-27T07:30:00.000Z')).toBe(at('2026-09-27T07:31:00.000Z'));
  });

  it('[DATA-49] names the instant of a date and time in the zone, whatever the host’s', () => {
    expect(zonedInstant('2026-11-09', '17:00', 'UTC')).toBe('2026-11-09T17:00:00.000Z');
    expect(zonedInstant('2026-11-09', '09:30', 'Asia/Kolkata')).toBe('2026-11-09T04:00:00.000Z');
    expect(zonedInstant('2026-11-09', '23:30', 'America/Los_Angeles')).toBe('2026-11-10T07:30:00.000Z');
  });

  it('[DATA-49] a time in a spring-forward gap moves forward by the gap', () => {
    expect(zonedInstant('2026-03-29', '02:30', 'Europe/Stockholm')).toBe('2026-03-29T01:30:00.000Z'); // shows 03:30
    expect(localTimeOfDay(zonedInstant('2026-03-29', '02:30', 'Europe/Stockholm'), 'Europe/Stockholm')).toBe('03:30');
    expect(zonedInstant('2026-03-08', '02:30', 'America/Los_Angeles')).toBe('2026-03-08T10:30:00.000Z'); // 03:30 PDT
    expect(zonedInstant('2026-03-29', '03:00', 'Europe/Stockholm')).toBe('2026-03-29T01:00:00.000Z'); // just after: as it is
    // Santiago skips midnight on 6 Sep 2026 (00:00 → 01:00): 00:30 is 01:30.
    expect(localTimeOfDay(zonedInstant('2026-09-06', '00:30', 'America/Santiago'), 'America/Santiago')).toBe('01:30');
  });

  it('[DATA-49] a time that happens twice, at a fall-back, is the earlier', () => {
    expect(zonedInstant('2026-10-25', '02:30', 'Europe/Stockholm')).toBe('2026-10-25T00:30:00.000Z'); // not 01:30Z
    expect(zonedInstant('2026-11-01', '01:30', 'America/Los_Angeles')).toBe('2026-11-01T08:30:00.000Z'); // PDT, not PST
    expect(zonedInstant('2026-10-25', '03:00', 'Europe/Stockholm')).toBe('2026-10-25T02:00:00.000Z'); // after: once
  });

  it('[DATA-50] an instant is read only in toISOString()’s form, exactly', () => {
    expect(isInstant('2026-11-09T16:00:00.000Z')).toBe(true);
    for (const v of [
      '2026-11-09T16:00:00Z',
      '2026-11-09 16:00:00.000Z',
      '2026-11-09T16:00:00.000+01:00',
      '2026-02-29T05:00:00.000Z',
      '2026-11-09T24:00:00.000Z',
      '2026-11-09',
      '',
      1_762_704_000_000,
      null,
      undefined,
    ])
      expect(isInstant(v), String(v)).toBe(false);
  });

  it('[DATA-50] an instant fits its date and time from 14 hours before them, read as UTC, to 12 after', () => {
    expect(instantFits(zonedInstant('2026-11-09', '17:00', 'Pacific/Kiritimati'), '2026-11-09', '17:00')).toBe(true); // +14
    expect(instantFits(zonedInstant('2026-11-09', '17:00', 'Etc/GMT+12'), '2026-11-09', '17:00')).toBe(true); // −12
    expect(instantFits('2026-11-09T03:00:00.000Z', '2026-11-09', '17:00')).toBe(true); // exactly −14 h
    expect(instantFits('2026-11-09T02:59:59.000Z', '2026-11-09', '17:00')).toBe(false);
    expect(instantFits('2026-11-10T05:00:00.999Z', '2026-11-09', '17:00')).toBe(true); // +12 h, the milliseconds dropped as SQL does
    expect(instantFits('2026-11-10T05:00:01.000Z', '2026-11-09', '17:00')).toBe(false);
    // An older build moved the date alone a day back: the instant no longer fits, so it reads as no time.
    expect(instantFits(zonedInstant('2026-11-09', '17:00', 'Europe/Stockholm'), '2026-11-08', '17:00')).toBe(false);
  });

  it('[DATA-50] a zone is known only when the platform knows it', () => {
    expect(isKnownZone('Europe/Stockholm')).toBe(true);
    for (const z of ['UTC', 'Etc/UTC', 'Etc/GMT+12', 'Asia/Calcutta', 'America/Argentina/Buenos_Aires'])
      expect(isKnownZone(z), z).toBe(true);
    for (const z of [
      'Mars/Olympus',
      '',
      'not a zone',
      '+01:00',
      'utc',
      'europe/stockholm',
      'EUROPE/STOCKHOLM',
      'Europe/STOCKHOLM',
      42,
      null,
    ])
      expect(isKnownZone(z), String(z)).toBe(false);
  });
});

describe('a day’s start, by the one rule of a time in a zone (R-373)', () => {
  const startsTheDay = (date: string, zone: string) => {
    const start = dayStartIn(date, zone);
    expect(start, `${zone} ${date}`).toBe(zonedInstant(date, '00:00', zone));
    if (localIsoDate(start, zone) !== date) {
      // A day the zone skipped (Pacific/Apia 2011-12-30, review F1 of 2db40ea) never shows: it starts where the next day does.
      const next = new Date(Date.parse(`${date}T00:00:00.000Z`) + DAY_MS).toISOString().slice(0, 10);
      expect(start, `${zone} ${date}: a skipped day`).toBe(dayStartIn(next, zone));
      return;
    }
    expect(localIsoDate(start, zone), `${zone} ${date}: the start falls on the day`).toBe(date);
    expect(
      localIsoDate(new Date(Date.parse(start) - 1000).toISOString(), zone),
      `${zone} ${date}: a second before is the day before`,
    ).not.toBe(date);
  };

  it('[DATA-49] [DATA-03] a midnight that happens twice starts the day at the earlier, so no instant of the day falls before its start', () => {
    startsTheDay('1995-09-15', 'Asia/Amman'); // the review's: 22:00Z before, though 21:30Z already reads as 15 Sep
    startsTheDay('2023-03-09', 'Antarctica/Casey');
    startsTheDay('1990-09-30', 'Africa/Tunis');
    startsTheDay('2026-09-06', 'America/Santiago'); // a skipped midnight: the day starts at the jump
    startsTheDay('2011-12-30', 'Pacific/Apia'); // a skipped day
  });

  it('[DATA-42] each renamed zone: both names are the same zone here, the older the one this platform lists; the device’s zones by their current names', () => {
    const listed = new Set(Intl.supportedValuesOf('timeZone'));
    const instants = ['2026-01-15T12:00:00Z', '2026-07-15T12:00:00Z', '1995-06-01T00:00:00Z'].map((i) => new Date(i));
    const wall = (zone: string) =>
      instants.map((d) =>
        new Intl.DateTimeFormat('en-US', { timeZone: zone, timeStyle: 'long', dateStyle: 'short' }).format(d),
      );
    for (const [older, current] of Object.entries(ZONE_RENAMES)) {
      expect([older, isKnownZone(older), isKnownZone(current)]).toEqual([older, true, true]);
      expect(wall(current), older).toEqual(wall(older));
      // a platform that lists the current name instead leaves the entry unneeded: update the table with its ICU
      expect(listed.has(older), `${older} is no longer listed by this platform`).toBe(true);
    }
    const zones = deviceZones();
    expect(zones.filter((z) => z in ZONE_RENAMES)).toEqual([]);
    expect(zones).toContain('Asia/Kolkata');
    expect(new Set(zones).size).toBe(zones.length);
  });

  it('[DATA-49] [DATA-03] in every zone the platform knows, on any day from 1990 to 2030, the day starts at its first instant', () => {
    const zones = deviceZones();
    const day = fc
      .integer({ min: Date.UTC(1990, 0, 1) / DAY_MS, max: Date.UTC(2030, 11, 31) / DAY_MS })
      .map((d) => new Date(d * DAY_MS).toISOString().slice(0, 10));
    fc.assert(
      fc.property(fc.constantFrom(...zones), day, (zone, date) => startsTheDay(date, zone)),
      { numRuns: 3000 },
    );
  });
});

describe('a costly reading, once per run of code', () => {
  it('[DATA-03] the sweep of 7114143: read once in a run of synchronous code, then afresh after it, so a zone change is still followed (ADR 073)', async () => {
    let zone = 'Europe/Stockholm';
    let reads = 0;
    const read = oncePerRun(() => {
      reads++;
      return zone;
    });
    for (let i = 0; i < 1000; i++) expect(read()).toBe('Europe/Stockholm');
    expect(reads).toBe(1);
    zone = 'Asia/Kolkata';
    await Promise.resolve();
    expect(read()).toBe('Asia/Kolkata');
    expect(reads).toBe(2);
  });
  it('[DATA-03] review F1 of a4cabf9: the device’s clock builds one Intl.DateTimeFormat for its zone in a run, however often it is read', async () => {
    const clock = deviceClock();
    void clock.timeZone; // the zone held, if a read earlier in this run hasn't already
    await Promise.resolve(); // a new run: the next read reads the host's zone afresh
    const built = vi.spyOn(Intl, 'DateTimeFormat');
    try {
      for (let i = 0; i < 1000; i++) void clock.timeZone;
      expect(built).toHaveBeenCalledTimes(1);
      await Promise.resolve();
      void clock.timeZone;
      expect(built).toHaveBeenCalledTimes(2);
    } finally {
      built.mockRestore();
    }
  });
});

describe('a jump of the clock between two of the minute’s turns (ADR 223)', () => {
  it('[DATA-03] [UI-108] more than CLOCK_JUMP_MS forward, or any step back, is a jump; a minute is not', () => {
    expect(clockJumped(0, 60_000)).toBe(false);
    expect(clockJumped(0, CLOCK_JUMP_MS)).toBe(false);
    expect(clockJumped(0, CLOCK_JUMP_MS + 1)).toBe(true);
    expect(clockJumped(60_000, 59_999)).toBe(true);
  });
});
