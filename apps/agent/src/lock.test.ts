import { readdirSync } from 'node:fs';
import { scaledTimeout } from '../../../scripts/lib/load-limits';
import { describe, expect, it, onTestFinished } from 'vitest';
import { LockFile } from '@cinnabar/storage/process-lock';
import { tempDir } from '../../../scripts/lib/temp-dir';
import { LOCK_WAIT_MS, lockProblem, takeLock } from './lock';

const NAME = 'service.lock.sqlite';
const HELD = 'The agent’s service is running: stop it first.';

/** A lock in a folder of its own, removed when the test finishes. No test opens a lock's file (ADR 256 decision 6). */
function lockIn(): { dir: string; lock: LockFile } {
  const dir = tempDir('agent-lock');
  onTestFinished(() => dir[Symbol.dispose]());
  return { dir: dir.path, lock: new LockFile(dir.path, NAME) };
}

// The lock itself, between processes, is storage's (`process-lock.test.ts`); here, the agent's words and its wait.
describe('[AGENT-33] one process holds the replica (ADR 256)', () => {
  it(
    '[AGENT-33] a second taker is refused in the service’s words, after waiting a second, and takes it once it is let go',
    () => {
      const { lock } = lockIn();
      const release = takeLock(lock);
      expect(lockProblem(lock)).toBe(HELD);
      const asked = Date.now();
      expect(() => takeLock(lock)).toThrow(HELD);
      expect(Date.now() - asked).toBeGreaterThanOrEqual(LOCK_WAIT_MS - 50);
      expect(() => takeLock(lock, 'Held by another command.')).toThrow('Held by another command.');
      release();
      expect(lockProblem(lock)).toBeNull();
      takeLock(lock)();
    },
    scaledTimeout(3 * LOCK_WAIT_MS + 5_000),
  ); // two refusals, each after its wait

  it('[AGENT-33] asking whether the service holds the replica never makes the lock’s file; it is never removed', () => {
    const { dir, lock } = lockIn();
    expect(lockProblem(lock)).toBeNull();
    expect(readdirSync(dir)).toEqual([]);
    takeLock(lock)();
    expect(readdirSync(dir)).toEqual([NAME]);
  });
});
