// ADR 176 decision 4 (D57): deletes a closed database's files from the browser's origin-private file system, which a
// native app's webview uses too, until the app moves to Evolu's own `deleteDatabase` (in 8.26.0; `todo()` before: B-21). This reaches
// under Evolu in two places, both read from its code: an account's database is a pool of sync access handles in the
// directory `.<name>` (`@evolu/web`'s `createWasmSqliteDriver`), and every Evolu worker takes the lock
// `evolu-leaderlock-<name>` before it opens that pool (`@evolu/common`'s `acquireLeaderLock`).

/** Why the files weren't deleted: still held after the wait, or the browser refused (its error, for the console and its words). */
export type DeleteRefusal = { reason: 'held' } | { reason: 'refused'; error: unknown };

export interface DeleteDatabaseDeps {
  locks: Pick<LockManager, 'request'>;
  /** The origin-private file system's root (`navigator.storage.getDirectory`). */
  root: () => Promise<FileSystemDirectoryHandle>;
  /** How long every window has to let go, the lock and the files together. */
  waitMs: number;
  /** The first retry's wait while a file is still held; each later one doubles, up to twenty times it. */
  retryMs: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const MAX_RETRY_FACTOR = 20;

/** Evolu's lock for one database (`createLeaderLockName` in `@evolu/common`'s `LockManager`, not exported). */
export const evoluLockName = (name: string): string => `evolu-leaderlock-${name}`;

/**
 * Deletes database `name`'s directory, all or nothing: null once it is gone, else why not. It holds Evolu's lock for
 * the database first: every Evolu worker takes it before it opens the files and closes them before it lets go, so
 * while it is held no live Evolu instance has them open, and a lock not let go within `waitMs` touches nothing. Then it
 * removes the directory with everything in it. Chromium (and Playwright's WebKit) refuse that removal while a file in
 * it is still held, by a worker that has ended but not yet let go (Chromium keeps them up to two seconds), and remove
 * nothing, so it is tried again until `waitMs` has passed; the system's WebKit removes it anyway (measured, D57).
 */
export async function deleteDatabaseFiles(name: string, d: DeleteDatabaseDeps): Promise<DeleteRefusal | null> {
  const deadline = d.now() + d.waitMs;
  const root = await d.root();
  const dir = `.${name}`;
  const remove = async (): Promise<DeleteRefusal | null> => {
    for (let wait = d.retryMs; ; wait = Math.min(wait * 2, d.retryMs * MAX_RETRY_FACTOR)) {
      const refused = await removeDirectory(root, dir);
      if (refused === null) return null;
      if (refused.name !== 'NoModificationAllowedError') return { reason: 'refused', error: refused };
      if (d.now() + wait > deadline) return { reason: 'held' };
      await d.sleep(wait);
    }
  };
  try {
    return await d.locks.request(
      evoluLockName(name),
      { mode: 'exclusive', signal: AbortSignal.timeout(d.waitMs) },
      remove,
    );
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) return { reason: 'held' }; // the lock wasn't let go in time
    throw e;
  }
}

/** Removes `dir` and everything in it: null when it is gone (or never was), else the browser's error. */
async function removeDirectory(root: FileSystemDirectoryHandle, dir: string): Promise<DOMException | null> {
  try {
    await root.removeEntry(dir, { recursive: true });
    return null;
  } catch (e) {
    if (!(e instanceof DOMException)) throw e;
    return e.name === 'NotFoundError' ? null : e;
  }
}

/** [UI-113] ADR 232 decision 6: the folders an earlier build's trace workers kept filler bytes in, on a phone that ran them. */
export const TRACE_DIRECTORIES = ['cinnabar-trace-sqlite', 'cinnabar-trace-files'] as const;

/** [UI-113] ADR 232 decision 6: deletes each of those folders whole, as `removeDirectory` does; any other failure is thrown. */
export async function removeTraceFolders(root: () => Promise<FileSystemDirectoryHandle>): Promise<void> {
  const at = await root();
  for (const dir of TRACE_DIRECTORIES) {
    const failed = await removeDirectory(at, dir);
    if (failed) throw failed;
  }
}

/** ADR 209: whether the origin's storage holds any database (a `.<name>` directory, as `deleteDatabaseFiles` reads it): an install's own storage. */
export async function hasDatabaseFiles(root: () => Promise<FileSystemDirectoryHandle>): Promise<boolean> {
  for await (const [name, handle] of (await root()).entries())
    if (handle.kind === 'directory' && name.startsWith('.')) return true;
  return false;
}
