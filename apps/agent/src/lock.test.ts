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
        // Each child says it has loaded, takes at the instant it is sent, and says how late it began; then every child,
        // above all the one that took, lives until the round ends, so a child slow to start finds a live holder, never
        // a lock its holder left by ending (which is rightly taken over). A second taker is then the lock's fault.
        const script = `const { takeLock } = await import(${JSON.stringify(lock)});
        const lines = (await import('node:readline')).createInterface({ input: process.stdin })[Symbol.asyncIterator]();
        console.log('ready');
        const at = Number((await lines.next()).value);
        while (Date.now() < at) {}
        const late = Date.now() - at;
        let outcome = 'took';
        try { takeLock(${JSON.stringify(path)}); } catch { outcome = 'refused'; }
        console.log(outcome + ' ' + late + 'ms late');
        await lines.next();`;
        const children = Array.from({ length: 6 }, () => {
          const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script]);
          onTestFinished(() => void child.kill());
          const said: string[] = [];
          const waiting: ((line: string) => void)[] = [];
          let rest = '';
          child.stdout.on('data', (d: Buffer) => {
            const lines = (rest + d.toString()).split('\n');
            rest = lines.pop() ?? '';
            for (const line of lines) (waiting.shift() ?? ((l: string) => said.push(l)))(line);
          });
          const next = () =>
            new Promise<string>((resolve) => (said.length ? resolve(said.shift()!) : waiting.push(resolve)));
          const closed = new Promise<void>((resolve) => child.on('close', () => resolve()));
          return { child, next, closed };
        });
        expect(await Promise.all(children.map((c) => c.next()))).toEqual(Array(6).fill('ready'));
        const at = Date.now() + 200; // sent to all at once: each waits for it, so all take at the same instant
        for (const { child } of children) child.stdin.write(`${at}\n`);
        const outcomes = await Promise.all(children.map((c) => c.next()));
        for (const { child } of children) child.stdin.end();
        await Promise.all(children.map((c) => c.closed));
        expect(
          outcomes.filter((o) => o.startsWith('took')),
          `round ${round}: ${outcomes.join(', ')}`,
        ).toHaveLength(1);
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
