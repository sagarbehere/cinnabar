// ADR 065: the full run (`verify:commit`) holds a lock while it runs, and `verify:fast` (or another
// full run) waits for it, so one tier's load can't slow the other's timing-sensitive tests; so do
// `npm test`, `npm run typecheck` and `npm run arch:check` started by hand (ADR 085). Per machine, in
// the test-impact folder every checkout shares.
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { impactDir } from './paths';

export interface FullRunLock {
  pid: number;
  commit: string;
  startedAt: string;
}

const lockFile = (): string => join(impactDir(), 'full-run.lock');

/** The pid of the full run holding the lock, passed to every step it starts, so they don't wait for it (ADR 085). */
export const FULL_RUN_PID_ENV = 'CINNABAR_FULL_RUN_PID';

/** A full run takes under 15 minutes: a lock older than this was left by a crash, whatever process has its pid now. */
const STALE_MS = 60 * 60_000;
/** Writing a lock takes milliseconds: one still unreadable after this was left by a run killed while writing it. */
const UNREADABLE_MS = 10_000;

/** The lock as read: its text and when the file was last written, or null when there is none. */
export interface LockFile {
  text: string;
  writtenAt: number;
}

/** A lock file read whole, or not. */
function parse(text: string): FullRunLock | null {
  let lock: Partial<FullRunLock>;
  try {
    lock = JSON.parse(text) as Partial<FullRunLock>;
  } catch {
    return null; // half-written while we read: the caller polls again
  }
  return typeof lock.pid === 'number' && typeof lock.commit === 'string' && typeof lock.startedAt === 'string'
    ? (lock as FullRunLock)
    : null;
}

/**
 * What the lock file says: `free` (none), `held` by a running full run, `stale` (its process gone, or
 * over an hour old: a crash, even one whose pid was reused), or `unreadable` (being written: wait).
 */
export function lockState(
  file: LockFile | null,
  alive: (pid: number) => boolean,
  now = Date.now(),
): { state: 'free' | 'unreadable' | 'stale' } | { state: 'held'; lock: FullRunLock } {
  if (file === null) return { state: 'free' };
  const lock = parse(file.text);
  if (!lock) return { state: now - file.writtenAt < UNREADABLE_MS ? 'unreadable' : 'stale' };
  return alive(lock.pid) && now - Date.parse(lock.startedAt) < STALE_MS ? { state: 'held', lock } : { state: 'stale' };
}

/** The running full run the lock names, or null. */
export function holder(file: LockFile | null, alive: (pid: number) => boolean, now = Date.now()): FullRunLock | null {
  const s = lockState(file, alive, now);
  return s.state === 'held' ? s.lock : null;
}

/** Whether a process exists (signal 0 tests without sending anything). */
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'; // it exists, but isn't ours
  }
}

/** The lock file now, or null; one removed while we read it counts as none. */
function readLock(): LockFile | null {
  try {
    const writtenAt = statSync(lockFile()).mtimeMs;
    return { text: readFileSync(lockFile(), 'utf8'), writtenAt };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/** The running full run that holds the lock now, or null (the agent's hook asks it, ADR 114). */
export const runningFullRun = (
  o: { read?: () => LockFile | null; alive?: (pid: number) => boolean } = {},
): FullRunLock | null => holder((o.read ?? readLock)(), o.alive ?? processAlive);

/**
 * Waits while a full run holds the lock, saying once what it waits for. A full run doesn't wait for
 * itself, nor do the steps it starts (`exempt`: the pid in their environment, ADR 085).
 */
export async function waitForFullRun(
  who: string,
  o: {
    sleep?: (ms: number) => Promise<void>;
    read?: () => LockFile | null;
    alive?: (pid: number) => boolean;
    exempt?: string;
  } = {},
): Promise<void> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const read = o.read ?? readLock;
  const alive = o.alive ?? processAlive;
  const exempt = o.exempt ?? process.env[FULL_RUN_PID_ENV];
  const ours = (pid: number) => pid === process.pid || String(pid) === exempt;
  let said = false;
  for (
    let s = lockState(read(), alive);
    s.state === 'unreadable' || (s.state === 'held' && !ours(s.lock.pid));
    s = lockState(read(), alive)
  ) {
    if (!said && s.state === 'held') {
      console.log(
        `${who}: waiting for the full run of ${s.lock.commit.slice(0, 7)} (started ${s.lock.startedAt.slice(11, 16)}, pid ${s.lock.pid}) to finish (ADR 065, ADR 085)`,
      );
      said = true;
    }
    await sleep(s.state === 'unreadable' ? 100 : 5_000);
  }
}

/**
 * Takes the lock for this process, waiting while another full run holds it, and drops it when the
 * process exits. Taking it is atomic (the file is created only if absent), so two full runs started
 * together run one after the other.
 */
export async function acquireFullRunLock(
  commit: string,
  o: { sleep?: (ms: number) => Promise<void>; alive?: (pid: number) => boolean } = {},
): Promise<void> {
  const alive = o.alive ?? processAlive;
  const mine = JSON.stringify({ pid: process.pid, commit, startedAt: new Date().toISOString() } satisfies FullRunLock);
  for (;;) {
    try {
      writeFileSync(lockFile(), mine, { flag: 'wx' });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    const seen = readLock();
    if (lockState(seen, alive).state !== 'stale') await waitForFullRun('verify:commit', { ...o, alive });
    else if (sameLock(readLock(), seen)) rmSync(lockFile(), { force: true }); // left by a crash, and unchanged since we judged it: take it over
  }
  process.env[FULL_RUN_PID_ENV] = String(process.pid); // inherited by every step this run starts (ADR 085)
  process.on('exit', () => releaseIfMine(process.pid));
}

const sameLock = (a: LockFile | null, b: LockFile | null) => a?.text === b?.text && a?.writtenAt === b?.writtenAt;

/** Drops the lock if this process holds it; another run's lock stays (ADR 065). */
export function releaseIfMine(pid: number): void {
  const file = readLock();
  if (file && parse(file.text)?.pid === pid) rmSync(lockFile(), { force: true });
}
