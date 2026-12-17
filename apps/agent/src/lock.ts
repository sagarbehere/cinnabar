// [AGENT-33] [AGENT-31] ADR 256: the agent's locks, each the system's lock on a file, held by an open exclusive
// transaction of Node's own SQLite on it. The system ends the lock with the connection, or with its process however that
// ends, so a lock is never left behind and never taken over. A lock's file is never removed: a file removed while held
// would let the next taker lock a new file of the same name beside it.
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

/** How long a taker waits for a lock before it is refused: long enough for another's check (`lockProblem`) to end. */
export const LOCK_WAIT_MS = 1000;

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

/** The service's lock, held: what a command that needs it stopped is told. */
const serviceHolds = 'The agent’s service is running: stop it first.';

/** [AGENT-33] Why the replica can't be used now (a service holds it), or null. Asking never creates the lock's file. */
export function lockProblem(lock: LockFile): string | null {
  if (!existsSync(pathOf(lock))) return null;
  const db = begun(lock, 0);
  if (db === null) return serviceHolds;
  db.exec('ROLLBACK');
  db.close();
  return null;
}

/**
 * [AGENT-33] Takes the lock for this process, waiting up to `LOCK_WAIT_MS`, or throws `holds`'s words while another
 * process (or another connection of this one) holds it. Returns how to let it go; letting go twice is no error.
 */
export function takeLock(lock: LockFile, holds: string = serviceHolds): () => void {
  const db = begun(lock, LOCK_WAIT_MS);
  if (db === null) throw new Error(holds);
  held.add(db);
  return () => {
    if (!held.delete(db)) return;
    db.close();
  };
}
