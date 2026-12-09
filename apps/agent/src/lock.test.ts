import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { replicaTimeoutMs } from '../../../scripts/lib/load-limits';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { lockProblem, processStart, startTicks, takeLock } from './lock';

function lockIn(): { dir: string; path: string } {
  const dir = tempDir('agent-lock');
  onTestFinished(() => dir[Symbol.dispose]());
  return { dir: dir.path, path: join(dir.path, 'service.lock') };
}

/** A process id no process has: one that ran and ended. */
const endedPid = (): number => spawnSync(process.execPath, ['-e', '0']).pid as number;

describe('[AGENT-33] one process holds the replica', () => {
  it('[AGENT-33] a second taker is refused while the first holds the lock, and can take it once it is let go', () => {
    const { dir, path } = lockIn();
    const release = takeLock(path);
    expect(lockProblem(path)).toBe(`The agent’s service is running (process ${process.pid}): stop it first.`);
    expect(() => takeLock(path)).toThrow(/is running/);
    release();
    expect(lockProblem(path)).toBeNull();
    takeLock(path)();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('[AGENT-33] a lock left by a process that ended is taken over', () => {
    const { dir, path } = lockIn();
    writeFileSync(path, JSON.stringify({ pid: endedPid(), started: 'Mon Dec  7 07:00:00 2026' }));
    expect(lockProblem(path)).toBeNull();
    const release = takeLock(path);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ pid: process.pid, started: processStart(process.pid) });
    release();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('[AGENT-33] a lock naming a live process that started at another time (its id reused) is taken over', () => {
    const { path } = lockIn();
    writeFileSync(path, JSON.stringify({ pid: process.pid, started: 'Thu Jan  1 00:00:00 1970' }));
    expect(lockProblem(path)).toBeNull();
    takeLock(path)();
  });

  it('[AGENT-33] a lock that can’t be read is held by no one', () => {
    const { path } = lockIn();
    writeFileSync(path, '{"pid": 12');
    expect(lockProblem(path)).toBeNull();
    takeLock(path)();
  });

  it(
    '[AGENT-33] of several processes taking a stale lock at the same instant, exactly one takes it, round after round',
    async () => {
      const lock = fileURLToPath(new URL('./lock.ts', import.meta.url));
      for (let round = 0; round < 3; round++) {
        const { path } = lockIn();
        writeFileSync(path, JSON.stringify({ pid: endedPid(), started: 'Mon Dec  7 07:00:00 2026' }));
        const at = Date.now() + 3000; // every child loaded by then, so all take at once
        const script = `const { takeLock } = await import(${JSON.stringify(lock)});
        while (Date.now() < ${at}) {}
        try { takeLock(${JSON.stringify(path)}); console.log('took'); await new Promise((r) => setTimeout(r, 1000)); }
        catch { console.log('refused'); }`;
        const outcomes = await Promise.all(
          Array.from({ length: 6 }, () => {
            const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script]);
            let out = '';
            child.stdout.on('data', (d: Buffer) => (out += d.toString()));
            return new Promise<string>((resolve) => child.on('close', () => resolve(out.trim())));
          }),
        );
        expect(
          outcomes.filter((o) => o === 'took'),
          `round ${round}: ${outcomes.join(', ')}`,
        ).toEqual(['took']);
      }
    },
    3 * replicaTimeoutMs(),
  ); // three rounds of six Node processes, each loading tsx

  it('[AGENT-33] letting go of a lock already gone is no error', () => {
    const { path } = lockIn();
    const release = takeLock(path);
    rmSync(path);
    expect(release).not.toThrow();
  });

  it('[AGENT-33] a process that has ended has no start', () => {
    expect(processStart(endedPid())).toBeNull();
    expect(processStart(process.pid)).toMatch(process.platform === 'linux' ? /^[0-9a-f-]{36}:\d+$/ : /\d{4}$/);
  });

  it('[AGENT-33] on Linux, the start is the kernel’s ticks since boot (field 22), read past a name holding spaces and parentheses', () => {
    const rest = 'S 1 1 1 0 -1 4194560 100 0 0 0 1 2 0 0 20 0 1 0 7947 9000 300';
    expect(startTicks(`4321 (node) ${rest}`)).toBe('7947');
    expect(startTicks(`4321 (a (b) c) ${rest}`)).toBe('7947');
    expect(startTicks('4321 (node) S 1')).toBeNull();
  });
});
