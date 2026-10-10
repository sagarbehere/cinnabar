// ADR 065: the full run (`verify:commit`) holds a lock while it runs, and `verify:fast` (or another
// full run) waits for it, so one tier's load can't slow the other's timing-sensitive tests. Per
// machine, in the test-impact folder every checkout shares.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { impactDir } from './paths';

export interface FullRunLock {
  pid: number;
  commit: string;
  startedAt: string;
}

const lockFile = (): string => join(impactDir(), 'full-run.lock');

/** A full run takes under 15 minutes: a lock older than this was left by a crash, whatever process has its pid now. */
const STALE_MS = 60 * 60_000;

/**
 * The running full run the lock names, or null: none, unreadable, its process gone (a crashed run),
 * or older than an hour (a crash whose pid was reused).
 */
export function holder(text: string | null, alive: (pid: number) => boolean, now = Date.now()): FullRunLock | null {
  if (text === null) return null;
  let lock: Partial<FullRunLock>;
  try {
    lock = JSON.parse(text) as Partial<FullRunLock>;
  } catch {
    return null; // half-written while we read: the next poll sees it whole
  }
  if (typeof lock.pid !== 'number' || typeof lock.commit !== 'string' || typeof lock.startedAt !== 'string') return null;
  return alive(lock.pid) && now - Date.parse(lock.startedAt) < STALE_MS ? (lock as FullRunLock) : null;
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

const readLock = (): string | null => (existsSync(lockFile()) ? readFileSync(lockFile(), 'utf8') : null);

/** Waits while another full run holds the lock, saying once what it waits for. */
export async function waitForFullRun(who: string, o: { sleep?: (ms: number) => Promise<void>; read?: () => string | null; alive?: (pid: number) => boolean } = {}): Promise<void> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const read = o.read ?? readLock;
  const alive = o.alive ?? processAlive;
  let said = false;
  for (let lock = holder(read(), alive); lock && lock.pid !== process.pid; lock = holder(read(), alive)) {
    if (!said) console.log(`${who}: waiting for the full run of ${lock.commit.slice(0, 7)} (started ${lock.startedAt.slice(11, 16)}, pid ${lock.pid}) to finish (ADR 065)`);
    said = true;
    await sleep(5_000);
  }
}

/**
 * Takes the lock for this process, waiting while another full run holds it, and drops it when the
 * process exits. Taking it is atomic (the file is created only if absent), so two full runs started
 * together run one after the other.
 */
export async function acquireFullRunLock(commit: string, o: { sleep?: (ms: number) => Promise<void>; alive?: (pid: number) => boolean } = {}): Promise<void> {
  const alive = o.alive ?? processAlive;
  const mine = JSON.stringify({ pid: process.pid, commit, startedAt: new Date().toISOString() } satisfies FullRunLock);
  for (;;) {
    try {
      writeFileSync(lockFile(), mine, { flag: 'wx' });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    if (holder(readLock(), alive)) await waitForFullRun('verify:commit', { ...o, alive });
    else rmSync(lockFile(), { force: true }); // left by a crash: take it over
  }
  process.on('exit', () => {
    if (holder(readLock(), () => true)?.pid === process.pid) rmSync(lockFile(), { force: true });
  });
}
