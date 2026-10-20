import { describe, expect, expectTypeOf, it } from 'vitest';
import { clockOnDay, dayOf, dayStartIn, deviceClock, localIsoDate, localTimeOfDay, zonedClock, type Clock } from './clock';
import type { CoreOptions } from './context';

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
        expect(localIsoDate(new Date(Date.parse(dayStartIn(date, zone)) - 1000).toISOString(), zone), `${date} ${zone}`).not.toBe(date);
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
    const day = clockOnDay('2026-09-27', zonedClock('Asia/Kolkata', () => now));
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
    const clock = deviceClock(() => zone, () => now);
    expect([clock.today(), clock.timeZone, clock.dayStart('2026-09-27')]).toEqual(['2026-09-27', 'Asia/Kolkata', '2026-09-26T18:30:00.000Z']);
    zone = 'America/Los_Angeles';
    expect([clock.today(), clock.timeZone, clock.dayStart('2026-09-27')]).toEqual(['2026-09-26', 'America/Los_Angeles', '2026-09-27T07:00:00.000Z']);
  });

  it('[DATA-03] a clock moved to another day reads the zone through, never a copy', () => {
    let zone = 'Asia/Kolkata';
    const day = clockOnDay('2026-09-27', deviceClock(() => zone, () => '2026-09-26T20:00:00.000Z'));
    zone = 'UTC';
    expect([day.timeZone, day.dayStart('2026-09-27'), day.today()]).toEqual(['UTC', '2026-09-27T00:00:00.000Z', '2026-09-27']);
  });

  it('[DATA-03] a new day for the tick is a new date, or a new zone on the same date', () => {
    let zone = 'Europe/Berlin';
    const clock = deviceClock(() => zone, () => '2026-09-27T10:00:00.000Z');
    const before = dayOf(clock);
    zone = 'Europe/Paris'; // the same date there
    expect(clock.today()).toBe('2026-09-27');
    expect(dayOf(clock)).not.toBe(before);
    expect(dayOf(zonedClock('Asia/Kolkata', () => '2026-09-27T10:00:00.000Z'))).toBe(dayOf(zonedClock('Asia/Kolkata', () => '2026-09-27T11:00:00.000Z')));
  });
});

describe('a context’s clock (ADR 128)', () => {
  it('[DATA-03] a context is given its clock: there is no default to the host’s zone, which for the agent is the VPS’s', () => {
    expectTypeOf<Pick<CoreOptions, 'clock'>>().toEqualTypeOf<{ clock: Clock }>(); // required, so a caller that forgets it doesn't compile
  });
});
