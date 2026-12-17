import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { replicaTimeoutMs } from '../../../scripts/lib/load-limits';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { isHeld, LockFile, tryLock } from './process-lock';

const NAME = 'held.lock.sqlite';
const lockModule = fileURLToPath(new URL('./process-lock.ts', import.meta.url));

/** A lock in a folder of its own, removed when the test finishes. No test opens a lock's file (ADR 256 decision 6). */
function lockIn(): { dir: string; lock: LockFile } {
  const dir = tempDir('process-lock');
  onTestFinished(() => dir[Symbol.dispose]());
  return { dir: dir.path, lock: new LockFile(dir.path, NAME) };
}

/** A child's script: `body` run with `lock`, the lock on `dir`'s file, and `lines`, its standard input line by line. */
const childScript = (
  dir: string,
  body: string,
): string => `const { LockFile, tryLock, isHeld } = await import(${JSON.stringify(lockModule)});
const lock = new LockFile(${JSON.stringify(dir)}, ${JSON.stringify(NAME)});
const lines = (await import('node:readline')).createInterface({ input: process.stdin })[Symbol.asyncIterator]();
${body}`;

/**
 * A Node process running `script` (with tsx), read line by line: `next` is its next line, and fails as soon as it ends
 * without one, saying how it ended and what it wrote; `send` writes to it (`null` ends its input); `kill` signals it; `ended`
 * says how it ended badly, or null. Killed when the test finishes.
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
    kill: (signal: NodeJS.Signals) => child.kill(signal),
    ended,
  };
}

describe('[AGENT-33] a lock one process holds at a time (ADR 256, ADR 257)', () => {
  it('[AGENT-33] a second taker is refused, waiting first, while the first holds the lock; let go, it is taken', () => {
    const { lock } = lockIn();
    const release = tryLock(lock, 0)!;
    expect(isHeld(lock)).toBe(true);
    const asked = Date.now();
    expect(tryLock(lock, 300)).toBeNull(); // another connection of this process
    expect(Date.now() - asked).toBeGreaterThanOrEqual(250);
    release();
    expect(isHeld(lock)).toBe(false);
    const again = tryLock(lock, 0)!;
    again();
    expect(again).not.toThrow(); // letting go twice is no error
  });

  it('[AGENT-33] asking whether a lock is held never makes its file; a lock is never removed, let go or not', () => {
    const { dir, lock } = lockIn();
    expect(isHeld(lock)).toBe(false);
    expect(readdirSync(dir)).toEqual([]);
    tryLock(lock, 0)!();
    expect(readdirSync(dir)).toEqual([NAME]);
  });

  it(
    '[AGENT-33] a lock held by another process refuses this one; when that process is killed, it is taken at once',
    async () => {
      const { dir, lock } = lockIn();
      const holder = lineChild(childScript(dir, `tryLock(lock, 0); console.log('holding'); await lines.next();`));
      expect(await holder.next()).toBe('holding');
      expect(isHeld(lock)).toBe(true);
      expect(tryLock(lock, 0)).toBeNull();
      holder.kill('SIGKILL');
      expect(await holder.ended).toMatch(/SIGKILL/);
      expect(isHeld(lock)).toBe(false); // the system ended its lock with it: nothing left to set aside
      tryLock(lock, 0)!();
      expect(existsSync(join(dir, NAME))).toBe(true); // its file left as it was
    },
    replicaTimeoutMs(),
  ); // a Node process loading tsx

  it(
    '[AGENT-33] a taker waiting through another process asking again and again is never refused',
    async () => {
      const { dir, lock } = lockIn();
      tryLock(lock, 0)!(); // its file there, so each ask takes and lets go of the lock
      const asker = lineChild(
        childScript(
          dir,
          `let asks = 0; let reading = true; lines.next().then(() => (reading = false));
          console.log('asking');
          while (reading) { isHeld(lock); asks++; await new Promise((r) => setImmediate(r)); }
          console.log(String(asks));`,
        ),
      );
      expect(await asker.next()).toBe('asking');
      for (let i = 0; i < 20; i++) {
        const release = tryLock(lock, 1000);
        expect(release).not.toBeNull();
        release!();
      }
      asker.send(null);
      expect(Number(await asker.next())).toBeGreaterThan(0);
      expect(await asker.ended).toBeNull();
    },
    replicaTimeoutMs(),
  ); // a Node process loading tsx

  it(
    '[AGENT-33] processes asking at once whether a lock is held never take each other’s asks for a holder',
    async () => {
      const { dir, lock } = lockIn();
      tryLock(lock, 0)!(); // its file there, held by no one
      const script = childScript(
        dir,
        `console.log('ready');
        const at = Number((await lines.next()).value);
        while (Date.now() < at) {}
        let held = 0;
        for (let i = 0; i < 2000; i++) if (isHeld(lock)) held++;
        console.log(String(held));
        await lines.next();`,
      );
      const askers = Array.from({ length: 4 }, () => lineChild(script));
      expect(await Promise.all(askers.map((c) => c.next()))).toEqual(Array(4).fill('ready'));
      const at = Date.now() + 200; // all asking at once, over and over
      for (const c of askers) c.send(`${at}\n`);
      expect(await Promise.all(askers.map((c) => c.next()))).toEqual(Array(4).fill('0'));
      for (const c of askers) c.send(null);
      expect(await Promise.all(askers.map((c) => c.ended))).toEqual(Array(4).fill(null));
    },
    replicaTimeoutMs(),
  ); // four Node processes loading tsx

  for (const takers of [2, 6])
    it(
      `[AGENT-33] of ${takers} processes taking a lock at one instant, while the one that took it lives, exactly one takes it, round after round`,
      async () => {
        for (let round = 0; round < 5; round++) {
          const { dir } = lockIn();
          // Each child says it has loaded, takes at the instant it is sent, and says how late it began; every child,
          // above all the one that took, lives until the round ends, so a second taker is the lock's fault.
          const script = childScript(
            dir,
            `console.log('ready');
            const at = Number((await lines.next()).value);
            while (Date.now() < at) {}
            const late = Date.now() - at;
            let outcome;
            try { outcome = tryLock(lock, 1000) ? 'took' : 'refused'; } catch (error) { outcome = 'failed: ' + error.message; }
            console.log(late + 'ms late, ' + outcome);
            await lines.next();`,
          );
          const children = Array.from({ length: takers }, () => lineChild(script));
          expect(await Promise.all(children.map((c) => c.next()))).toEqual(Array(takers).fill('ready'));
          const at = Date.now() + 200; // sent to all at once: each waits for it, so all take at the same instant
          for (const c of children) c.send(`${at}\n`);
          const outcomes = await Promise.all(children.map((c) => c.next()));
          for (const c of children) c.send(null);
          expect(await Promise.all(children.map((c) => c.ended))).toEqual(Array(takers).fill(null));
          const said = `round ${round}: ${outcomes.join('; ')}`;
          expect(
            outcomes.filter((o) => o.endsWith(', took')),
            said,
          ).toHaveLength(1);
          // the rest refused, never a child that failed some other way
          expect(
            outcomes.filter((o) => o.endsWith(', refused')),
            said,
          ).toHaveLength(takers - 1);
        }
      },
      5 * replicaTimeoutMs(),
    ); // five rounds of Node processes, each loading tsx
});
