// [AGENT-33] One process holds the replica: the service keeps `service.lock` in the installation's folder, naming its
// process id and when that process started, so a lock left by a process that ended (or whose id another process now has,
// after a reboot) is told apart from a live one. Taken by linking a whole file into place, which fails if one is there.
import { execFileSync } from 'node:child_process';
import { linkSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { writePrivateFile } from './folder';

/** What a lock names: its process and when that process started, as the system tells it. */
interface Holder {
  pid: number;
  started: string;
}

/** When process `pid` started, as `ps` tells it (the same on macOS and Linux), or null when there is no such process. */
export function processStart(pid: number): string | null {
  try {
    return (
      execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { LC_ALL: 'C' } }).trim() ||
      null
    );
  } catch (error) {
    // `ps` exits 1 when no process has the id: that is the answer, not a failure
    if ((error as { status?: unknown }).status === 1) return null;
    throw error;
  }
}

const readHolder = (path: string): Holder | null => {
  try {
    const held = JSON.parse(readFileSync(path, 'utf8')) as Partial<Holder>;
    return typeof held.pid === 'number' && typeof held.started === 'string'
      ? { pid: held.pid, started: held.started }
      : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    if (error instanceof SyntaxError) return { pid: -1, started: '' }; // a lock half written or damaged: held by no one
    throw error;
  }
};

/** Whether the process a lock names is still running: the same id, started at the same time. */
const isLive = (holder: Holder): boolean => holder.pid > 0 && processStart(holder.pid) === holder.started;

/** [AGENT-33] Why the replica can't be used now (a live service holds it), or null. */
export function lockProblem(path: string): string | null {
  const holder = readHolder(path);
  return holder && isLive(holder) ? `The agent’s service is running (process ${holder.pid}): stop it first.` : null;
}

/**
 * [AGENT-33] Takes the lock for this process, or throws why it can't: a live process holds it. A lock left by one that
 * ended is set aside first. Returns how to let it go.
 */
export function takeLock(path: string, pid = process.pid): () => void {
  const started = processStart(pid);
  if (started === null) throw new Error(`No process ${pid} to hold the lock.`);
  const mine = JSON.stringify({ pid, started });
  const ours = `${path}.${randomBytes(6).toString('hex')}.new`;
  writePrivateFile(ours, mine);
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        linkSync(ours, path);
        return () => {
          if (readFileSync(path, 'utf8') === mine) rmSync(path, { force: true });
        };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
      const problem = lockProblem(path);
      if (problem) throw new Error(problem);
      // left by a process that ended: moved aside (only one taker can move it; another's ENOENT tries again), then taken
      const stale = `${path}.${randomBytes(6).toString('hex')}.stale`;
      try {
        renameSync(path, stale);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      rmSync(stale, { force: true });
    }
    throw new Error('Another process took the agent’s lock at the same moment: try again.');
  } finally {
    rmSync(ours, { force: true });
  }
}
