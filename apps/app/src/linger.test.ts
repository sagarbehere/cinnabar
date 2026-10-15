import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Status } from '@cinnabar/filter';
import { lingerTimers, statusChanged, type Linger } from './linger';

const linger = (status: Status = 'open'): Linger => ({ destination: 'Upcoming', startedAt: null, status });

describe('lingering tasks', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[CMD-33] a task completed or reopened while its countdown runs is picked out; one gone, or unchanged, is not', () => {
    const lingering = new Map([['a', linger('open')], ['b', linger('done')], ['c', linger('open')], ['d', linger('open')]]);
    const now = new Map<string, Status>([['a', 'done'], ['b', 'open'], ['c', 'open']]); // d is gone
    expect(statusChanged(lingering, now)).toEqual(['a', 'b']);
  });

  it('[UI-17] a countdown ends after its time, once, and the task stops lingering', () => {
    const lingering = new Map([['a', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: 5000, now: () => Date.now(), expired });
    t.sync(() => false);
    t.sync(() => false); // syncing again doesn't start a second timer
    vi.advanceTimersByTime(4999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledWith(expect.objectContaining({ destination: 'Upcoming' }));
    expect(lingering.size).toBe(0);
  });

  it('[UI-17] editing pauses a countdown, and it restarts from full', () => {
    const lingering = new Map([['a', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: 5000, now: () => Date.now(), expired });
    t.sync(() => false);
    vi.advanceTimersByTime(4000);
    t.sync(() => true);
    expect(lingering.get('a')?.startedAt).toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(expired).not.toHaveBeenCalled();
    t.sync(() => false);
    vi.advanceTimersByTime(4999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('[UI-17] stopping ends a countdown without expiring it; stopAll ends every one', () => {
    const lingering = new Map([['a', linger()], ['b', linger()], ['c', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: 5000, now: () => Date.now(), expired });
    t.sync(() => false);
    t.stop('a');
    expect([...lingering.keys()]).toEqual(['b', 'c']);
    t.stopAll();
    vi.advanceTimersByTime(10_000);
    expect(lingering.size).toBe(0);
    expect(expired).not.toHaveBeenCalled();
  });
});
