import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageWriteError } from '@cinnabar/storage/adapter';
import { commandJob, createRunner } from './runner';

const later = (ms: number, value: string, log: string[]) =>
  new Promise<string>((resolve) => setTimeout(() => {
    log.push(value);
    resolve(value);
  }, ms));

describe('the serial queue (ADR 053)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[CMD-47] runs jobs one after another, in the order they were queued, and returns each result', async () => {
    const log: string[] = [];
    const { enqueue } = createRunner({ report: vi.fn(), timeoutMs: 10_000 });
    const a = enqueue(() => later(30, 'a', log));
    const b = enqueue(() => later(10, 'b', log)); // shorter, but queued second
    await vi.advanceTimersByTimeAsync(50);
    expect(await a).toBe('a');
    expect(await b).toBe('b');
    expect(log).toEqual(['a', 'b']);
  });

  it('[CMD-47] a job that throws is reported, once, and its promise resolves to undefined; the next job still runs', async () => {
    const report = vi.fn();
    const { enqueue } = createRunner({ report, timeoutMs: 10_000 });
    const boom = new Error('boom');
    const failed = enqueue(() => { throw boom; }, 'Set do date');
    const next = enqueue(() => 'ran');
    expect(await failed).toBeUndefined(); // no unhandled rejection for callers that don't wait
    expect(await next).toBe('ran');
    expect(report).toHaveBeenCalledWith(boom, 'Set do date');
  });

  it('[UI-73] ADR 159: a job queued with enqueueOrThrow waits its turn, and its error is the caller\'s, not reported; the queue goes on', async () => {
    const report = vi.fn();
    const log: string[] = [];
    const { enqueue, enqueueOrThrow } = createRunner({ report, timeoutMs: 10_000 });
    const first = enqueue(() => later(10, 'first', log));
    const boom = new Error('boom');
    const start = enqueueOrThrow(() => { log.push('start'); throw boom; }, 'Open the account');
    const caught = start.catch((e: unknown) => e);
    const next = enqueue(() => 'ran');
    await vi.advanceTimersByTimeAsync(20);
    expect(await first).toBe('first');
    expect(await caught).toBe(boom);
    expect(await next).toBe('ran');
    expect(log).toEqual(['first', 'start']);
    expect(report).not.toHaveBeenCalled();
  });

  it('ADR 159: a job queued with enqueueOrThrow has no watchdog: slower than the timeout, it finishes, and the job behind it waits', async () => {
    const report = vi.fn();
    const log: string[] = [];
    const { enqueue, enqueueOrThrow } = createRunner({ report, timeoutMs: 1_000 });
    const start = enqueueOrThrow(() => later(5_000, 'start', log), 'Open the account');
    const next = enqueue(() => void log.push('next'));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await start).toBe('start');
    await next;
    expect(log).toEqual(['start', 'next']);
    expect(report).not.toHaveBeenCalled();
  });

  it('[CMD-47] a job that never settles is released after the timeout and reported as stuck; later jobs run', async () => {
    const report = vi.fn();
    const { enqueue } = createRunner({ report, timeoutMs: 10_000 });
    const stuck = enqueue(() => new Promise<void>(() => {}), 'Save view');
    const next = enqueue(() => 'ran');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(report).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await next).toBe('ran');
    expect(await stuck).toBeUndefined();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ stuck: true }), 'Save view');
  });

  it('[CMD-47] a job that awaits a nested enqueue waits for itself until the watchdog releases it (ADR 053, decision 3)', async () => {
    const report = vi.fn();
    const { enqueue } = createRunner({ report, timeoutMs: 10_000 });
    const outer = enqueue(async () => enqueue(() => 'inner'), 'outer');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ stuck: true }), 'outer');
    expect(await outer).toBeUndefined(); // released, it resolves like any failed job: nothing left to reject
  });

  it('[CMD-47] a released job that settles later changes nothing: its result is dropped', async () => {
    const report = vi.fn();
    const { enqueue } = createRunner({ report, timeoutMs: 10_000 });
    let finish: (v: string) => void = () => {};
    const slow = enqueue(() => new Promise<string>((r) => { finish = r; }));
    await vi.advanceTimersByTimeAsync(10_000);
    finish('late');
    await vi.advanceTimersByTimeAsync(0);
    expect(await slow).toBeUndefined();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('[CMD-47] post queues a job nobody waits for, in order, and reports its failure the same way', async () => {
    const log: string[] = [];
    const report = vi.fn();
    const { enqueue, post } = createRunner({ report, timeoutMs: 10_000 });
    post(() => later(20, 'posted', log), 'Show the list');
    post(() => { throw new Error('boom'); }, 'Show the list');
    const after = enqueue(() => later(1, 'after', log));
    await vi.advanceTimersByTimeAsync(30);
    expect(await after).toBe('after');
    expect(log).toEqual(['posted', 'after']);
    expect(report).toHaveBeenCalledWith(expect.any(Error), 'Show the list');
  });
});

describe('a command and its follow-up as one job (ADR 053)', () => {
  const words = (e: unknown) => `failed: ${(e as Error).message}`;

  it('[CMD-47] on success: the field is cleared, then after and always run, in that order', async () => {
    const log: string[] = [];
    await commandJob({ run: async () => void log.push('run'), problem: words, field: (p) => log.push(`field ${p}`), after: () => log.push('after'), always: () => log.push('always') })();
    expect(log).toEqual(['run', 'field null', 'after', 'always']);
  });

  it('[CMD-47] [UI-73] on failure with a field: the field gets the words, after is skipped, always still runs', async () => {
    const log: string[] = [];
    await commandJob({ run: () => Promise.reject(new Error('taken')), problem: words, field: (p) => log.push(`field ${p}`), after: () => log.push('after'), always: () => log.push('always') })();
    expect(log).toEqual(['field failed: taken', 'always']);
  });

  it('[CMD-47] [UI-73] a failure with no field to show it is rethrown, for the queue to report', async () => {
    const always = vi.fn();
    await expect(commandJob({ run: async () => {}, problem: words, after: () => { throw new Error('reload'); }, always })()).rejects.toThrow('reload');
    expect(always).toHaveBeenCalled();
  });
});

describe("a form's command when storage fails the write (Q72, R-141)", () => {
  it('[UI-73] the error is the queue\'s (the banner), not the field\'s', async () => {
    const field = vi.fn();
    const failure = new StorageWriteError({ type: 'UnknownError' });
    await expect(commandJob({ run: () => Promise.reject(failure), problem: () => 'words', field })()).rejects.toBe(failure);
    expect(field).not.toHaveBeenCalled();
  });
});
