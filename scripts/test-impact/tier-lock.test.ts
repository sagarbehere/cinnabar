import { describe, expect, it } from 'vitest';
import { holder, waitForFullRun } from './tier-lock';

// ADR 065: the two test tiers don't run at the same time on one machine.

const lock = (pid: number) => JSON.stringify({ pid, commit: 'abc1234def', startedAt: '2026-10-10T19:05:00.000Z' });

describe('the lock between the test tiers (ADR 065)', () => {
  it('names a running full run; none, a broken file, or a process that is gone (a crashed run) hold nothing', () => {
    expect(holder(lock(42), () => true)).toEqual({ pid: 42, commit: 'abc1234def', startedAt: '2026-10-10T19:05:00.000Z' });
    expect(holder(lock(42), () => false)).toBeNull();
    expect(holder(null, () => true)).toBeNull();
    expect(holder('{"pid": 4', () => true)).toBeNull();
    expect(holder('{"pid": "42"}', () => true)).toBeNull();
  });

  it('waits while the full run holds the lock, says so once, and goes on when it ends', async () => {
    const reads = [lock(42), lock(42), null];
    let slept = 0;
    await waitForFullRun('verify:fast', { read: () => reads.shift() ?? null, alive: () => true, sleep: async () => void slept++ });
    expect(slept).toBe(2);
  });

  it('does not wait for itself, or for a lock left by a run that crashed', async () => {
    let slept = 0;
    const sleep = async () => void slept++;
    await waitForFullRun('verify:commit', { read: () => lock(process.pid), alive: () => true, sleep });
    await waitForFullRun('verify:fast', { read: () => lock(42), alive: () => false, sleep });
    expect(slept).toBe(0);
  });
});
