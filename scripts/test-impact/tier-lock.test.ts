import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquireFullRunLock, holder, lockState, releaseIfMine, waitForFullRun } from './tier-lock';

// ADR 065: the two test tiers don't run at the same time on one machine.

const lock = (pid: number, startedAt = new Date().toISOString()) => JSON.stringify({ pid, commit: 'abc1234def', startedAt });

describe('the lock between the test tiers (ADR 065)', () => {
  it('names a running full run; none, a broken file, or a process that is gone (a crashed run) hold nothing', () => {
    const at = '2026-10-10T19:05:00.000Z';
    const soon = Date.parse(at) + 60_000;
    expect(holder(lock(42, at), () => true, soon)).toEqual({ pid: 42, commit: 'abc1234def', startedAt: at });
    expect(holder(lock(42, at), () => true, soon + 60 * 60_000)).toBeNull(); // over an hour: a crash whose pid was reused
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

describe('taking the lock (ADR 065)', () => {
  let dir: string;
  const before = process.env.TEST_IMPACT_DIR;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tier-lock-'));
    process.env.TEST_IMPACT_DIR = dir;
  });
  afterEach(() => {
    if (before === undefined) delete process.env.TEST_IMPACT_DIR;
    else process.env.TEST_IMPACT_DIR = before;
  });
  const file = () => join(dir, 'full-run.lock');
  const mine = () => JSON.parse(readFileSync(file(), 'utf8')).pid;

  it('takes a free lock, naming this process and its commit', async () => {
    await acquireFullRunLock('abc1234def');
    expect(mine()).toBe(process.pid);
    expect(JSON.parse(readFileSync(file(), 'utf8')).commit).toBe('abc1234def');
  });

  it('takes over a lock left by a crash', async () => {
    writeFileSync(file(), lock(999_999));
    await acquireFullRunLock('abc1234def', { alive: (pid) => pid === process.pid });
    expect(mine()).toBe(process.pid);
  });

  it('waits while another full run holds it, then takes it', async () => {
    writeFileSync(file(), lock(42));
    let waited = 0;
    const sleep = async () => {
      waited++;
      rmSync(file()); // the other run ends and drops its lock
    };
    await acquireFullRunLock('abc1234def', { sleep, alive: () => true });
    expect(waited).toBe(1);
    expect(existsSync(file()) && mine()).toBe(process.pid);
  });

  it('waits on a lock still being written, instead of taking it over (review F1)', async () => {
    writeFileSync(file(), '{"pid": 4');
    expect(lockState('{"pid": 4', () => true).state).toBe('unreadable');
    let polls = 0;
    const sleep = async () => {
      polls++;
      rmSync(file());
    };
    await acquireFullRunLock('abc1234def', { sleep, alive: () => true });
    expect(polls).toBe(1);
    expect(mine()).toBe(process.pid);
  });

  it('on exit drops its own lock and leaves another run\'s (review F2)', () => {
    writeFileSync(file(), lock(42));
    releaseIfMine(process.pid);
    expect(existsSync(file())).toBe(true);
    writeFileSync(file(), lock(process.pid));
    releaseIfMine(process.pid);
    expect(existsSync(file())).toBe(false);
  });
});
