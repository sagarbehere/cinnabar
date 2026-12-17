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

/**
 * A Node process running `script` (with tsx), read line by line: `next` is its next line, and fails as soon as it ends
 * without one, saying how it ended and what it wrote; `send` writes to it (`null` ends its input); `ended` says how it
 * ended badly, or null. Killed when the test finishes.
 */
function lineChild(script: string) {
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script]);
  onTestFinished(() => void child.kill());
  const said: string[] = [];
  const waiting: { resolve: (line: string) => void; reject: (error: Error) => void }[] = [];
  let rest = '';
  let errors = '';
  let failure: Error | null = null;
  const fail = (error: Error) => {
    failure ??= error;
    for (const w of waiting.splice(0)) w.reject(failure);
  };
  child.stdout.on('data', (d: Buffer) => {
    const lines = (rest + d.toString()).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) {
      const w = waiting.shift();
      if (w) w.resolve(line);
      else said.push(line);
    }
  });
  child.stderr.on('data', (d: Buffer) => (errors += d.toString()));
  child.stdin.on('error', fail); // writing to a child that has ended: the reason is in how it ended
  const ended = new Promise<string | null>((resolve) =>
    child.on('close', (code, signal) => {
      const how = code === 0 ? null : `a child ended (${code ?? signal}): ${errors}`;
      fail(new Error(how ?? `a child ended without saying more: ${errors}`));
      resolve(how);
    }),
  );
  return {
    next: () =>
      new Promise<string>((resolve, reject) => {
        const line = said.shift();
        if (line !== undefined) resolve(line);
        else if (failure) reject(failure);
        else waiting.push({ resolve, reject });
      }),
    send: (text: string | null) => (text === null ? child.stdin.end() : child.stdin.write(text)),
    ended,
  };
}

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
    '[AGENT-33] of six processes taking a stale lock at one instant, while the one that took it lives, exactly one takes it, round after round',
    async () => {
      const lock = fileURLToPath(new URL('./lock.ts', import.meta.url));
      for (let round = 0; round < 3; round++) {
        const { path } = lockIn();
        writeFileSync(path, JSON.stringify({ pid: endedPid(), started: 'Mon Dec  7 07:00:00 2026' }));
        // Each child says it has loaded, takes at the instant it is sent, and says how late it began; then every child,
        // above all the one that took, lives until the round ends, so a child slow to start finds a live holder, never
        // a lock its holder left by ending (which is rightly taken over). A second taker is then the lock's fault.
        // Six arrivals milliseconds apart rarely meet inside a takeover of microseconds: this proves the lock works
        // between processes, not that no interleaving of takers can both win.
        const script = `const { takeLock } = await import(${JSON.stringify(lock)});
        const lines = (await import('node:readline')).createInterface({ input: process.stdin })[Symbol.asyncIterator]();
        console.log('ready');
        const at = Number((await lines.next()).value);
        while (Date.now() < at) {}
        const late = Date.now() - at;
        let outcome = 'took';
        try { takeLock(${JSON.stringify(path)}); } catch (error) { outcome = 'refused: ' + error.message; }
        console.log(late + 'ms late, ' + outcome);
        await lines.next();`;
        const children = Array.from({ length: 6 }, () => lineChild(script));
        expect(await Promise.all(children.map((c) => c.next()))).toEqual(Array(6).fill('ready'));
        const at = Date.now() + 200; // sent to all at once: each waits for it, so all take at the same instant
        for (const c of children) c.send(`${at}\n`);
        const outcomes = await Promise.all(children.map((c) => c.next()));
        for (const c of children) c.send(null);
        expect(await Promise.all(children.map((c) => c.ended))).toEqual(Array(6).fill(null));
        const said = `round ${round}: ${outcomes.join('; ')}`;
        expect(
          outcomes.filter((o) => o.endsWith(', took')),
          said,
        ).toHaveLength(1);
        // a refusal is the lock's own, never a child that failed some other way
        for (const o of outcomes.filter((o) => !o.endsWith(', took')))
          expect(o, said).toMatch(/, refused: (The agent’s service is running|Another process took the agent’s lock)/);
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
