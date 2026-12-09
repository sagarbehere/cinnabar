import { describe, expect, it } from 'vitest';
import { formatInstantTime, zonedInstant } from './clock';
import { ownTimeZoneElsewhere, shownDate } from './shown-date';

// [UI-98] [DATA-48] D108: how a date shows to a viewer. Rows are `tasks_v`'s columns as core reads them.
const due = (date: string, time: string, zone: string) => ({
  due_date: date,
  due_time: time,
  due_zone: zone,
  due_at: zonedInstant(date, time, zone),
});

describe('a date as shown (ADR 200 decision 8)', () => {
  it('[UI-98] [DATA-48] a fixed time shows on its instant’s local day and time for the viewer; set in the viewer’s zone, nothing more', () => {
    expect(shownDate(due('2026-10-02', '17:00', 'Europe/Stockholm'), 'due_date', 'Europe/Stockholm')).toEqual({
      day: '2026-10-02',
      time: '17:00',
      elsewhere: null,
    });
    // 17:00 in Kolkata is 04:30 the same day in Los Angeles; seen there, Kolkata's wall clock follows (D108)
    expect(shownDate(due('2026-10-02', '17:00', 'Asia/Kolkata'), 'due_date', 'America/Los_Angeles')).toEqual({
      day: '2026-10-02',
      time: '04:30',
      elsewhere: { zone: 'Asia/Kolkata', day: '2026-10-02', time: '17:00' },
    });
    // 02:00 in Kolkata is the day before in Los Angeles
    expect(shownDate(due('2026-10-02', '02:00', 'Asia/Kolkata'), 'due_date', 'America/Los_Angeles')).toMatchObject({
      day: '2026-10-01',
      time: '13:30',
    });
  });
  it('[UI-98] D108: another zone showing the same wall clock adds nothing', () => {
    expect(shownDate(due('2026-10-02', '17:00', 'Europe/Paris'), 'due_date', 'Europe/Stockholm')).toEqual({
      day: '2026-10-02',
      time: '17:00',
      elsewhere: null,
    });
  });
  it('[UI-98] the do time floats: shown as stored, whatever the zone', () => {
    expect(shownDate({ do_date: '2026-10-02', do_time: '09:30' }, 'do_date', 'Asia/Kolkata')).toEqual({
      day: '2026-10-02',
      time: '09:30',
      elsewhere: null,
    });
  });
  it('[UI-98] [DATA-50] no time, or a fixed time whose instant doesn’t read, shows the stored day alone; no date, nothing', () => {
    expect(shownDate({ deadline: '2026-10-03', deadline_time: null, deadline_at: null }, 'deadline', 'UTC')).toEqual({
      day: '2026-10-03',
      time: null,
      elsewhere: null,
    });
    expect(
      shownDate(
        { due_date: '2026-10-02', due_time: '17:00', due_zone: 'Asia/Kolkata', due_at: null },
        'due_date',
        'UTC',
      ),
    ).toEqual({ day: '2026-10-02', time: null, elsewhere: null });
    expect(shownDate({ due_date: null }, 'due_date', 'UTC')).toBeNull();
    expect(shownDate({ due_date: 'soon' }, 'due_date', 'UTC')).toBeNull();
  });
  it('[UI-98] a zone this device doesn’t know names no place', () => {
    expect(
      shownDate({ ...due('2026-10-02', '17:00', 'UTC'), due_zone: 'Mars/Olympus' }, 'due_date', 'Asia/Kolkata'),
    ).toEqual({ day: '2026-10-02', time: '22:30', elsewhere: null });
  });
});

describe('an editor’s zone (D110)', () => {
  it('[UI-98] D110: an own fixed time set in another zone names it; the viewer’s zone, a floating time, an inherited one or no time don’t', () => {
    const own = {
      due_time__own: '02:00',
      due_zone__own: 'Asia/Kolkata',
      deadline_time__own: '09:00',
      deadline_zone__own: 'Mars/Olympus',
      do_time__own: '08:00',
    };
    expect(ownTimeZoneElsewhere(own, 'due_date', 'America/Los_Angeles')).toBe('Asia/Kolkata');
    expect(ownTimeZoneElsewhere(own, 'due_date', 'Asia/Kolkata')).toBeNull();
    // [DATA-42] one zone by another platform's name (Chrome writes Asia/Calcutta) is the viewer's
    expect(ownTimeZoneElsewhere({ ...own, due_zone__own: 'Asia/Calcutta' }, 'due_date', 'Asia/Kolkata')).toBeNull();
    expect(ownTimeZoneElsewhere(own, 'deadline', 'UTC')).toBeNull(); // a zone this device doesn't know
    expect(ownTimeZoneElsewhere(own, 'do_date', 'UTC')).toBeNull();
    expect(ownTimeZoneElsewhere({ due_time: '02:00', due_zone: 'Asia/Kolkata' }, 'due_date', 'UTC')).toBeNull(); // inherited: not its own
  });
  it('[UI-98] R-383: an instant’s time as shown, in the zone and the time format', () => {
    expect(formatInstantTime('2026-09-30T08:35:00.000Z', 'Asia/Kolkata', '12h')).toBe('2:05 pm');
    expect(formatInstantTime('2026-09-30T08:35:00.000Z', 'UTC', '24h')).toBe('08:35');
  });
});
