import { describe, expect, it } from 'vitest';
import {
  exitCodeOf,
  isUnmeasured,
  judgedByLoad,
  judgedStepName,
  retryArgs,
  verdictNote,
  verdictPassed,
  type LoadJudgeDeps,
} from './load-judge';

const BUSY = 7;
const QUIET = 3;
const LOADED = 20;
const MINUTE = 60_000;

/** A machine on a fake clock: loaded until `quietAt`, quiet from then; a try may set the load it sees (`during`), which lasts until the clock next moves. */
function machine(quietAt: number) {
  const m = {
    t: 0,
    quietAt,
    during: undefined as number | undefined,
    tryEnd: -1,
    retried: [] as number[],
  };
  const deps: LoadJudgeDeps = {
    load: () => (m.during !== undefined && m.t <= m.tryEnd ? m.during : m.t >= m.quietAt ? QUIET : LOADED),
    busy: BUSY,
    waitMs: 10 * MINUTE,
    pollMs: 15_000,
    sleep: async (ms) => void (m.t += ms),
    now: () => m.t,
    onRetry: (load) => m.retried.push(load),
  };
  return { m, deps };
}

/** An attempt that gives each try's result in turn, and, when given, sets the load that try sees. */
function attempts(
  results: boolean[],
  loads: (number | undefined)[],
  m: { t: number; during: number | undefined; tryEnd: number },
) {
  const calls: boolean[] = [];
  return {
    calls,
    attempt: async (retry: boolean) => {
      const i = calls.length;
      calls.push(retry);
      m.during = loads[i];
      m.tryEnd = m.t;
      return results[i] ?? false;
    },
  };
}

describe('ADR 217: a budget judged by the load', () => {
  it('passes at any load without a retry', async () => {
    const { m, deps } = machine(Infinity);
    const a = attempts([true], [LOADED], m);
    expect(await judgedByLoad(a.attempt, deps)).toEqual({ kind: 'passed' });
    expect(a.calls).toEqual([false]);
  });

  it('fails on a quiet machine without a retry', async () => {
    const { m, deps } = machine(0);
    const a = attempts([false], [QUIET], m);
    expect(await judgedByLoad(a.attempt, deps)).toEqual({ kind: 'failed', load: QUIET });
    expect(a.calls).toEqual([false]);
  });

  it('retries a failure under load once the machine is quiet, and passes if the retry does', async () => {
    const { m, deps } = machine(5 * MINUTE);
    const a = attempts([false, true], [LOADED, undefined], m);
    expect(await judgedByLoad(a.attempt, deps)).toEqual({ kind: 'passed-on-retry', load: LOADED });
    expect(a.calls).toEqual([false, true]);
    expect(m.retried).toEqual([LOADED]);
    expect(m.t).toBeGreaterThanOrEqual(5 * MINUTE);
  });

  it('fails when the retry on a quiet machine fails too', async () => {
    const { m, deps } = machine(MINUTE);
    const a = attempts([false, false], [LOADED, undefined], m);
    expect(await judgedByLoad(a.attempt, deps)).toEqual({ kind: 'failed', load: QUIET });
  });

  it('leaves it unmeasured when the machine never goes quiet within the wait', async () => {
    const { m, deps } = machine(Infinity);
    const a = attempts([false], [undefined], m);
    expect(await judgedByLoad(a.attempt, deps)).toEqual({ kind: 'unmeasured', load: LOADED });
    expect(a.calls).toEqual([false]);
    expect(m.t).toBeGreaterThanOrEqual(10 * MINUTE);
  });

  it('leaves it unmeasured when the retry fails under load again', async () => {
    const { m, deps } = machine(MINUTE);
    const a = attempts([false, false], [LOADED, 25], m);
    expect(await judgedByLoad(a.attempt, deps)).toEqual({ kind: 'unmeasured', load: 25 });
  });

  it('counts a load that rose during the try, even from a quiet start', async () => {
    const { m, deps } = machine(0);
    const a = attempts([false, true], [LOADED, undefined], m);
    expect(await judgedByLoad(a.attempt, deps)).toEqual({ kind: 'passed-on-retry', load: LOADED });
  });

  it('names and notes each verdict', () => {
    expect(verdictPassed({ kind: 'passed' })).toBe(true);
    expect(verdictPassed({ kind: 'passed-on-retry', load: 20 })).toBe(true);
    expect(verdictPassed({ kind: 'failed', load: 3 })).toBe(false);
    expect(verdictPassed({ kind: 'unmeasured', load: 20 })).toBe(false);
    expect(judgedStepName('test:perf', { kind: 'unmeasured', load: 23.4 })).toBe('test:perf (unmeasured, load 23)');
    expect(judgedStepName('test:perf', { kind: 'failed', load: 3 })).toBe('test:perf');
    expect(verdictNote('test:perf', { kind: 'passed' }, BUSY)).toBeNull();
    expect(verdictNote('test:perf', { kind: 'unmeasured', load: 20 }, BUSY)).toContain('UNMEASURED');
    expect(verdictNote('test:perf', { kind: 'passed-on-retry', load: 20 }, BUSY)).toContain('quiet machine');
  });

  it('reruns only the failed tests when the command is Playwright', () => {
    expect(retryArgs(['playwright', 'test', '--config', 'x.ts'])).toEqual([
      'playwright',
      'test',
      '--config',
      'x.ts',
      '--last-failed',
    ]);
    expect(retryArgs(['vitest', 'run'])).toEqual(['vitest', 'run']);
  });

  it('marks an unmeasured step so the report finds it, and exits by verdict', () => {
    expect(isUnmeasured(judgedStepName('perf:browser', { kind: 'unmeasured', load: 20 }))).toBe(true);
    expect(isUnmeasured('perf:browser')).toBe(false);
    expect(isUnmeasured('e2e (flaky)')).toBe(false);
    expect(exitCodeOf({ kind: 'passed' })).toBe(0);
    expect(exitCodeOf({ kind: 'passed-on-retry', load: 20 })).toBe(0);
    expect(exitCodeOf({ kind: 'failed', load: 3 })).toBe(1);
    expect(exitCodeOf({ kind: 'unmeasured', load: 20 })).toBe(2);
  });
});
