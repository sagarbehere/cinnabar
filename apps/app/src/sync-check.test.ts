import { describe, expect, it } from 'vitest';
import { SYNC_CHECK_MS } from '@cinnabar/ui/logic';
import { startSyncChecks } from './sync-check';

/** A page whose visibility and online events the test drives, with timers it runs by hand. */
function page(shown = true) {
  const listeners = { shown: [] as (() => void)[], hidden: [] as (() => void)[], online: [] as (() => void)[] };
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let id = 0;
  let checks = 0;
  startSyncChecks({
    life: { shown: () => shown, onShown: (l) => void listeners.shown.push(l), onHidden: (l) => void listeners.hidden.push(l), onOnline: (l) => void listeners.online.push(l) },
    timers: { set: (fn, ms) => (timers.set(++id, { fn, ms }), id), clear: (h) => void timers.delete(h as number) },
    check: () => void checks++,
  });
  return {
    checks: () => checks,
    waiting: () => [...timers.values()].map((t) => t.ms),
    elapse: () => [...timers.entries()].forEach(([key, t]) => (timers.delete(key), t.fn())),
    show: () => ((shown = true), listeners.shown.forEach((l) => l())),
    hide: () => ((shown = false), listeners.hidden.forEach((l) => l())),
    online: () => listeners.online.forEach((l) => l()),
  };
}

describe('the sync check (ADR 185)', () => {
  it('[SYNC-24] every 5 minutes while shown, one wait at a time', () => {
    const p = page();
    expect(p.checks()).toBe(0);
    expect(p.waiting()).toEqual([SYNC_CHECK_MS]);
    p.elapse();
    p.elapse();
    expect(p.checks()).toBe(2);
    expect(p.waiting()).toEqual([SYNC_CHECK_MS]);
  });

  it('[SYNC-24] at once when shown again or back online, the wait starting over; none while hidden', () => {
    const p = page();
    p.hide();
    expect(p.waiting()).toEqual([]);
    p.show();
    expect(p.checks()).toBe(1);
    expect(p.waiting()).toEqual([SYNC_CHECK_MS]);
    p.online();
    expect(p.checks()).toBe(2);
    expect(p.waiting()).toEqual([SYNC_CHECK_MS]);
  });

  it('[SYNC-24] back online while hidden checks nothing and starts no wait (review F3 of a953fd4)', () => {
    const p = page();
    p.hide();
    p.online();
    expect(p.checks()).toBe(0);
    expect(p.waiting()).toEqual([]);
  });

  it('[SYNC-24] a page that opens hidden waits to be shown', () => {
    const p = page(false);
    expect(p.waiting()).toEqual([]);
    p.show();
    expect(p.checks()).toBe(1);
  });
});
