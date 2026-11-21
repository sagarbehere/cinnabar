import { describe, expect, it } from 'vitest';
import { fakeTimers, shownPage } from '../testing';
import { UPDATE_CHECK_MS, whileShown } from './timing';

describe('a job run while the page is shown (R-306)', () => {
  const EVERY = 60_000;
  /** A page the test shows and hides, a clock, and the timers it runs (`fakeTimers`), with a job that notes when it ran. */
  function page(everyMs: number, shown = true) {
    const timers = fakeTimers();
    let now = 0;
    const runs: number[] = [];
    const life = shownPage(shown);
    const base = { timers, life, everyMs, run: () => void runs.push(now) };
    const job = whileShown(base);
    return {
      job,
      runs,
      advance: (ms: number) => ((now += ms), timers.advance(ms)),
      show: life.show,
      hide: life.hide,
    };
  }

  it('[DATA-03] [UI-81] every N while shown, the start not running it, each run starting the wait again; none while hidden', () => {
    const p = page(EVERY);
    p.advance(EVERY - 1);
    expect(p.runs).toEqual([]);
    p.advance(1);
    p.advance(EVERY);
    expect(p.runs).toEqual([EVERY, 2 * EVERY]);
    p.hide();
    p.advance(10 * EVERY);
    expect(p.runs).toHaveLength(2);
  });

  it('[DATA-03] shown again, it runs at once and the wait starts over; hidden, nothing runs', () => {
    const p = page(EVERY);
    p.advance(EVERY - 10);
    p.hide();
    p.advance(EVERY);
    expect(p.runs).toEqual([]); // the run comes when it is shown
    p.show();
    p.advance(EVERY - 1);
    expect(p.runs).toEqual([2 * EVERY - 10]);
    p.advance(1);
    expect(p.runs).toHaveLength(2);
  });

  it('[DATA-03] a page that opens hidden waits to be shown', () => {
    const p = page(EVERY, false);
    p.advance(10 * EVERY);
    expect(p.runs).toEqual([]);
    p.show();
    expect(p.runs).toEqual([10 * EVERY]);
  });

  it('[UI-81] the update check: shown again, it looks at once, a minute after the last look too (the owner, 2026-11-04)', () => {
    const p = page(UPDATE_CHECK_MS);
    p.advance(UPDATE_CHECK_MS); // the first look, while shown
    p.advance(60_000);
    p.hide();
    p.show(); // back to the app a minute later: it looks again
    expect(p.runs).toEqual([UPDATE_CHECK_MS, UPDATE_CHECK_MS + 60_000]);
    p.advance(UPDATE_CHECK_MS); // and the wait starts over from there
    expect(p.runs).toEqual([UPDATE_CHECK_MS, UPDATE_CHECK_MS + 60_000, 2 * UPDATE_CHECK_MS + 60_000]);
  });

  it('[UI-81] stopped, it runs no more, shown or not', () => {
    const p = page(UPDATE_CHECK_MS);
    p.job.stop();
    p.advance(2 * UPDATE_CHECK_MS);
    p.hide();
    p.show();
    expect(p.runs).toEqual([]);
  });
});
