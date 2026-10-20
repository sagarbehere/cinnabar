import { describe, expect, it } from 'vitest';
import { fakeTimers } from '../testing';
import { createTodayTick, TODAY_CHECK_MS } from './timing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { dayOf, deviceClock } from '@cinnabar/core';

describe('the today tick (ADR 073)', () => {
  function setup() {
    const timers = fakeTimers();
    let today = FIXTURE_TODAY;
    const seen: string[] = [];
    const tick = createTodayTick({ timers, day: () => today, changed: (t) => seen.push(t) });
    return { timers, tick, seen, setToday: (t: string) => (today = t) };
  }

  it('[DATA-03] a new day is noticed within a minute, once', () => {
    const { timers, seen, setToday } = setup();
    timers.advance(TODAY_CHECK_MS);
    expect(seen).toEqual([]); // the same day: nothing to do
    setToday('2026-09-28');
    timers.advance(TODAY_CHECK_MS - 1);
    expect(seen).toEqual([]);
    timers.advance(1);
    expect(seen).toEqual(['2026-09-28']);
    timers.advance(10 * TODAY_CHECK_MS);
    expect(seen).toEqual(['2026-09-28']); // not again every minute
  });

  it('[DATA-03] showing the window again checks at once; stopping stops the checks', () => {
    const { timers, tick, seen, setToday } = setup();
    setToday('2026-09-28');
    tick.check();
    expect(seen).toEqual(['2026-09-28']);
    tick.stop();
    setToday('2026-09-29');
    timers.advance(10 * TODAY_CHECK_MS);
    expect(seen).toEqual(['2026-09-28']);
  });

  it('[DATA-03] a change of the device’s zone is a new day, the date the same (ADR 073 decision 10)', () => {
    const timers = fakeTimers();
    let zone = 'Europe/Berlin';
    const clock = deviceClock(() => zone, () => `${FIXTURE_TODAY}T10:00:00.000Z`);
    const seen: string[] = [];
    createTodayTick({ timers, day: () => dayOf(clock), changed: (d) => seen.push(d) });
    zone = 'Europe/Paris';
    timers.advance(TODAY_CHECK_MS);
    expect(seen).toEqual([`${FIXTURE_TODAY} Europe/Paris`]);
  });
});
