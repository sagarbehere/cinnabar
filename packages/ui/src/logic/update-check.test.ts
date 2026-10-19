import { describe, expect, it } from 'vitest';
import { fakeTimers } from '../testing';
import { UPDATE_CHECK_MS } from './timing';
import { watchForNewVersions } from './update-check';

describe('looking for a new version (ADR 147 decision 5)', () => {
  function watching() {
    const timers = fakeTimers();
    let now = 0;
    const state = { shown: true, looks: [] as number[] };
    const watch = watchForNewVersions({
      timers: { set: timers.set, clear: timers.clear }, now: () => now, shown: () => state.shown, look: () => void state.looks.push(now),
    });
    const advance = (ms: number) => {
      now += ms;
      timers.advance(ms);
    };
    return { state, watch, advance, at: (ms: number) => void (now = ms) };
  }

  it('[UI-81] a window that stays visible looks every 15 minutes; a hidden one doesn’t', () => {
    const w = watching();
    w.advance(UPDATE_CHECK_MS - 1);
    expect(w.state.looks).toEqual([]); // registering looked
    w.advance(1);
    w.advance(UPDATE_CHECK_MS);
    expect(w.state.looks).toEqual([UPDATE_CHECK_MS, 2 * UPDATE_CHECK_MS]);
    w.state.shown = false;
    w.advance(UPDATE_CHECK_MS);
    expect(w.state.looks).toHaveLength(2);
  });

  it('[UI-81] shown again: it looks if 15 minutes have passed since the last look, else waits', () => {
    const w = watching();
    w.state.shown = false;
    w.advance(UPDATE_CHECK_MS + 5);
    w.state.shown = true;
    w.watch.whenShown();
    expect(w.state.looks).toEqual([UPDATE_CHECK_MS + 5]);
    w.watch.whenShown();
    expect(w.state.looks).toHaveLength(1); // just looked
    w.watch.stop();
    w.advance(10 * UPDATE_CHECK_MS);
    expect(w.state.looks).toHaveLength(1); // stopped
  });

  it('[UI-81] a look when shown again starts the 15 minutes again: the next comes 15 minutes after it, not later', () => {
    const w = watching();
    w.state.shown = false;
    w.advance(UPDATE_CHECK_MS + 60_000); // hidden through the first tick
    w.state.shown = true;
    w.watch.whenShown(); // shown again at 16 minutes: it looks
    w.advance(UPDATE_CHECK_MS);
    expect(w.state.looks).toEqual([UPDATE_CHECK_MS + 60_000, 2 * UPDATE_CHECK_MS + 60_000]);
  });
});
