import { describe, expect, it } from 'vitest';
import { fakeTimers } from './fake-timers';
import { createTodayTick, TODAY_CHECK_MS } from './timing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

describe('the today tick (ADR 073)', () => {
  function setup() {
    const timers = fakeTimers();
    let today = FIXTURE_TODAY;
    const seen: string[] = [];
    const tick = createTodayTick({ timers, today: () => today, changed: (t) => seen.push(t) });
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
});
