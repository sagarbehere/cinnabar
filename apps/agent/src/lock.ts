// [AGENT-33] One process holds the replica: the service keeps `service.lock` in the installation's folder, naming its
// process id and when that process started, so a lock left by a process that ended (or whose id another process now has,
// after a reboot) is told apart from a live one. Taken by linking a whole file into place, which fails if one is there.
import { execFileSync } from 'node:child_process';
import { closeSync, linkSync, openSync, readFileSync, rmSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { writePrivateFile } from './folder';
import { parsedJson } from '@cinnabar/core';
import { isRecord } from '@cinnabar/filter';

/** What a lock names: its process and when that process started, as the system tells it. */
interface Holder {
  pid: number;
  started: string;
}

/**
 * When process `pid` started, as text compared for equality, or null when there is no such process. On Linux the kernel's
 * start in clock ticks since boot (`/proc/<pid>/stat`), with the boot's id so an id reused after a reboot isn't taken for
 * the old process: `ps`'s start there is worked out from the wall clock's boot time, so it moves when the clock is set.
 * On macOS, `ps`'s, which the kernel keeps as it was.
 */
export function processStart(pid: number): string | null {
  return process.platform === 'linux' ? linuxStart(pid) : psStart(pid);
}

/** [AGENT-33] A process's start in ticks since boot, from its `/proc/<pid>/stat` text: field 22, counted after the name's `)`. */
export function startTicks(stat: string): string | null {
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' '); // the name, in parentheses, may hold spaces and `)`
  const ticks = fields[19]; // fields 3 onward: field 22 is the 20th
  return ticks !== undefined && /^\d+$/.test(ticks) ? ticks : null;
}

function linuxStart(pid: number): string | null {
  const stat = readIfThere(`/proc/${pid}/stat`);
  if (stat === null) return null;
  const ticks = startTicks(stat);
  if (ticks === null) throw new Error(`/proc/${pid}/stat doesn’t name when the process started.`);
  return `${readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()}:${ticks}`;
}

function psStart(pid: number): string | null {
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

/** The holder a lock's text names; a lock half written or damaged is held by no one. */
function holderIn(text: string): Holder {
  const held = parsedJson(text)?.value;
  return isRecord(held) && typeof held['pid'] === 'number' && typeof held['started'] === 'string'
    ? { pid: held['pid'], started: held['started'] }
    : { pid: -1, started: '' };
}

/** A file's text, or null when it is gone. */
function readIfThere(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Whether the process a lock names is still running: the same id, started at the same time. */
const isLive = (holder: Holder): boolean => holder.pid > 0 && processStart(holder.pid) === holder.started;

/** [AGENT-33] Why the replica can't be used now (a live service holds it), or null. */
export function lockProblem(path: string): string | null {
  const text = readIfThere(path);
  return text === null ? null : liveProblem(holderIn(text), serviceHolds);
}

/** The service's lock, held: what a command that needs it stopped is told. */
const serviceHolds = (pid: number) => `The agent’s service is running (process ${pid}): stop it first.`;

const liveProblem = (holder: Holder, holds: (pid: number) => string): string | null =>
  isLive(holder) ? holds(holder.pid) : null;

/** A takeover file older than this was left by a taker that ended mid-way: a takeover takes milliseconds. */
const TAKEOVER_STALE_MS = 10_000;

/**
 * Runs `job` as the one process setting a stale lock aside, holding `<lock>.takeover` (made exclusively) meanwhile; null
 * when another process is doing so now. A takeover file left by a taker that ended is removed first.
 */
function asTheOneTakingOver<T>(path: string, job: () => T): T | null {
  const takeover = `${path}.takeover`;
  const left = statSync(takeover, { throwIfNoEntry: false });
  // arch-exception(clock-now): a file's age, by the file system's own clock (its mtime), not a time of the account's
  if (left && Date.now() - left.mtimeMs > TAKEOVER_STALE_MS) rmSync(takeover, { force: true });
  try {
    closeSync(openSync(takeover, 'wx', 0o600));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
    throw error;
  }
  try {
    return job();
  } finally {
    rmSync(takeover, { force: true });
  }
}

/** Links `ours` into place as the lock: false when a lock is already there. */
function linked(ours: string, path: string): boolean {
  try {
    linkSync(ours, path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
}

/**
 * [AGENT-33] Takes the lock for this process, or throws why it can't: a live process holds it, or another is taking it
 * at the same moment. A lock left by a process that ended is set aside by one taker at a time (`asTheOneTakingOver`),
 * which removes it only while it still names that process. Returns how to let it go.
 */
export function takeLock(path: string, pid = process.pid, holds: (pid: number) => string = serviceHolds): () => void {
  const started = processStart(pid);
  if (started === null) throw new Error(`No process ${pid} to hold the lock.`);
  const mine = JSON.stringify({ pid, started });
  const ours = `${path}.${randomBytes(6).toString('hex')}.new`;
  writePrivateFile(ours, mine);
  const letGo = () => {
    if (readIfThere(path) === mine) rmSync(path, { force: true });
  };
  try {
    if (linked(ours, path)) return letGo;
    // judged and compared by one reading: the lock as read here is the one found stale, and the one removed
    const seen = readIfThere(path);
    const problem = seen === null ? null : liveProblem(holderIn(seen), holds);
    if (problem) throw new Error(problem);
    const took = asTheOneTakingOver(path, () => {
      // still the lock judged stale above? Another taker may have taken it meanwhile
      if (readIfThere(path) !== seen) return false;
      // a lock gone since (its holder let it go) is not removed: another may have linked one in its place
      if (seen !== null) rmSync(path, { force: true });
      return linked(ours, path);
    });
    if (took) return letGo;
    throw new Error('Another process took the agent’s lock at the same moment: try again.');
  } finally {
    rmSync(ours, { force: true });
  }
}
