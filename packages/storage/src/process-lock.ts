// ADR 256, ADR 257: a lock one process holds at a time, the system's lock on a file, held by an open exclusive
// transaction of Node's own SQLite on it. The system ends the lock with the connection, or with its process however that
// ends, so a lock is never left behind and never taken over. A lock's file is never removed: a file removed while held
// would let the next taker lock a new file of the same name beside it. Used by the agent (one process on its replica,
// one settings change at a time) and by the full run (one at a time on a machine).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * A lock's file. Its path is readable only here: a process's lock on a file ends when the process closes any descriptor
 * of that file, so nothing else may open it (ADR 256 decision 6). Its bare name is readable, for listing a folder.
 */
export class LockFile {
  constructor(
    dir: string,
    readonly name: string,
  ) {
    paths.set(this, join(dir, name));
  }
}

const paths = new WeakMap<LockFile, string>();
const pathOf = (lock: LockFile): string => paths.get(lock)!; // set by the only constructor

/** The connections holding this process's locks: kept, as a connection dropped is closed when collected. */
const held = new Set<DatabaseSync>();

/** SQLite's primary result code for a lock another connection holds (an extended code adds bits above it). */
const SQLITE_BUSY = 5;

/** Whether `error` is SQLite's refusal of a lock someone else holds. */
const isBusy = (error: unknown): boolean =>
  typeof (error as { errcode?: unknown }).errcode === 'number' &&
  ((error as { errcode: number }).errcode & 0xff) === SQLITE_BUSY;

/**
 * The lock taken on `lock`'s file through a new connection, waiting up to `waitMs`: the connection, holding it, or null
 * when another holds it. The transaction is left open: the holder's connection runs no other statement, since a
 * `COMMIT` or `ROLLBACK` would let the lock go.
 */
function begun(lock: LockFile, waitMs: number): DatabaseSync | null {
  const db = new DatabaseSync(pathOf(lock), { timeout: waitMs });
  try {
    db.exec('BEGIN EXCLUSIVE');
    return db;
  } catch (error) {
    db.close();
    if (isBusy(error)) return null;
    throw error;
  }
}

/**
 * Whether another process (or another connection of this one) holds `lock`. Asking reads the file, a shared lock, which
 * other askers' shared locks never refuse and a holder's exclusive lock always does; it never creates the file.
 */
export function isHeld(lock: LockFile): boolean {
  if (!existsSync(pathOf(lock))) return false;
  const db = new DatabaseSync(pathOf(lock), { timeout: 0 });
  try {
    db.exec('BEGIN; SELECT count(*) FROM sqlite_master; ROLLBACK');
    return false;
  } catch (error) {
    if (isBusy(error)) return true;
    throw error;
  } finally {
    db.close();
  }
}

/**
 * Takes `lock` for this process, waiting up to `waitMs` while another holds it: how to let it go (twice is no error), or
 * null when another still holds it.
 */
export function tryLock(lock: LockFile, waitMs: number): (() => void) | null {
  const db = begun(lock, waitMs);
  if (db === null) return null;
  held.add(db);
  return () => {
    if (!held.delete(db)) return;
    db.close();
  };
}
