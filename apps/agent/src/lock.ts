// [AGENT-33] [AGENT-31] ADR 256: the agent's locks (one process on the replica, one settings change at a time), each a
// lock the system holds on a file in the installation's folder (`@cinnabar/storage/process-lock`): ended with its
// process however that ends, never left behind, never taken over, its file never removed.
import { isHeld, tryLock, type LockFile } from '@cinnabar/storage/process-lock';

/** How long a taker waits for a lock before it is refused: long enough for another's check (`lockProblem`) to end. */
export const LOCK_WAIT_MS = 1000;

/** The service's lock, held: what a command that needs it stopped is told. */
const serviceHolds = 'The agent’s service is running: stop it first.';

/** [AGENT-33] Why the replica can't be used now (a service holds it), or null. Asking never creates the lock's file. */
export const lockProblem = (lock: LockFile): string | null => (isHeld(lock) ? serviceHolds : null);

/**
 * [AGENT-33] Takes the lock for this process, waiting up to `LOCK_WAIT_MS`, or throws `holds`'s words while another
 * process (or another connection of this one) holds it. Returns how to let it go; letting go twice is no error.
 */
export function takeLock(lock: LockFile, holds: string = serviceHolds): () => void {
  const release = tryLock(lock, LOCK_WAIT_MS);
  if (release === null) throw new Error(holds);
  return release;
}
