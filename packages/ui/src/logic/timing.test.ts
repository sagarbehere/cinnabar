import { describe, expect, it } from 'vitest';
import { fakeTimers } from '../testing';
import { createTodayTick, TODAY_CHECK_MS, UPDATE_CHECK_MS, whileShown } from './timing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { dayOf, deviceClock } from '@cinnabar/core';

/** A page the test shows and hides (`ShownLife`), shown to start with. */
function shownPage(shown = true) {
  const listeners = { shown: [] as (() => void)[], hidden: [] as (() => void)[] };
  return {
    shown: () => shown,
    onShown: (l: () => void) => void listeners.shown.push(l),
    onHidden: (l: () => void) => void listeners.hidden.push(l),
    show: () => ((shown = true), listeners.shown.forEach((l) => l())),
    hide: () => ((shown = false), listeners.hidden.forEach((l) => l())),
  };
}

describe('the today tick (ADR 073)', () => {
  function setup() {
    const timers = fakeTimers();
    let today = FIXTURE_TODAY;
    const seen: string[] = [];
    const life = shownPage();
    const tick = createTodayTick({ timers, life, day: () => today, changed: (t) => seen.push(t) });
    return { timers, tick, seen, life, setToday: (t: string) => (today = t) };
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

  it('[DATA-03] showing the window again checks at once, and none run while it is hidden; stopping stops the checks', () => {
    const { timers, tick, seen, life, setToday } = setup();
    life.hide();
    setToday('2026-09-28');
    timers.advance(10 * TODAY_CHECK_MS);
    expect(seen).toEqual([]);
    life.show();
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
    createTodayTick({ timers, life: shownPage(), day: () => dayOf(clock), changed: (d) => seen.push(d) });
    zone = 'Europe/Paris';
    timers.advance(TODAY_CHECK_MS);
    expect(seen).toEqual([`${FIXTURE_TODAY} Europe/Paris`]);
  });
});

describe('a job run while the page is shown (R-306)', () => {
  /** A page the test shows and hides, a clock, and the timers it runs (`fakeTimers`), with a job that notes when it ran. */
  function page(onShown: 'always' | 'ifDue', everyMs: number, shown = true) {
    const timers = fakeTimers();
    let now = 0;
    const runs: number[] = [];
    const life = shownPage(shown);
    const base = { timers, life, everyMs, run: () => void runs.push(now) };
    const job = onShown === 'always' ? whileShown({ ...base, onShown }) : whileShown({ ...base, onShown, now: () => now });
    return {
      job, runs,
      advance: (ms: number) => ((now += ms), timers.advance(ms)),
      show: life.show,
      hide: life.hide,
    };
  }

  it('[DATA-03] [UI-81] every N while shown, the start not running it, each run starting the wait again; none while hidden', () => {
    const p = page('always', TODAY_CHECK_MS);
    p.advance(TODAY_CHECK_MS - 1);
    expect(p.runs).toEqual([]);
    p.advance(1);
    p.advance(TODAY_CHECK_MS);
    expect(p.runs).toEqual([TODAY_CHECK_MS, 2 * TODAY_CHECK_MS]);
    p.hide();
    p.advance(10 * TODAY_CHECK_MS);
    expect(p.runs).toHaveLength(2);
  });

  it('[DATA-03] `always`: shown again, or asked (back online), it runs at once and the wait starts over; asked while hidden, nothing', () => {
    const p = page('always', TODAY_CHECK_MS);
    p.advance(TODAY_CHECK_MS - 10);
    p.hide();
    p.job.runNow();
    expect(p.runs).toEqual([]); // the run comes when it is shown
    p.show();
    p.advance(TODAY_CHECK_MS - 1);
    p.job.runNow();
    p.advance(TODAY_CHECK_MS - 1);
    expect(p.runs).toEqual([TODAY_CHECK_MS - 10, 2 * TODAY_CHECK_MS - 11]);
    p.advance(1);
    expect(p.runs).toHaveLength(3);
  });

  it('[DATA-03] a page that opens hidden waits to be shown', () => {
    const p = page('always', TODAY_CHECK_MS, false);
    p.advance(10 * TODAY_CHECK_MS);
    expect(p.runs).toEqual([]);
    p.show();
    expect(p.runs).toEqual([10 * TODAY_CHECK_MS]);
  });

  it('[UI-81] `ifDue`: shown again, it runs if N has passed since the last run, else waits out the rest, never longer', () => {
    const p = page('ifDue', UPDATE_CHECK_MS);
    p.hide();
    p.advance(UPDATE_CHECK_MS + 60_000); // hidden through the first
    p.show();
    expect(p.runs).toEqual([UPDATE_CHECK_MS + 60_000]);
    p.advance(60_000);
    p.hide();
    p.show(); // a minute after the run: not due
    expect(p.runs).toHaveLength(1);
    p.advance(UPDATE_CHECK_MS - 60_000); // the rest of the 15 minutes
    expect(p.runs).toEqual([UPDATE_CHECK_MS + 60_000, 2 * UPDATE_CHECK_MS + 60_000]);
  });

  it('[UI-81] stopped, it runs no more, shown or asked', () => {
    const p = page('ifDue', UPDATE_CHECK_MS);
    p.job.stop();
    p.advance(2 * UPDATE_CHECK_MS);
    p.hide();
    p.show();
    p.job.runNow();
    expect(p.runs).toEqual([]);
  });
});
