import { describe, expect, it } from 'vitest';
import { deleteDatabaseFiles, evoluLockName, hasDatabaseFiles, type DeleteDatabaseDeps } from './delete';

/**
 * A fake origin-private root holding one database's directory, whose removal is refused while `held` says so (as
 * Chromium and WebKit refuse it, removing nothing, D57); the lock records its name and whether removal ran inside it.
 */
function fakes(
  o: { held?: (attempt: number) => boolean; refuse?: DOMException; gone?: boolean; lockTimesOut?: boolean } = {},
) {
  let time = 0;
  let inLock = false;
  const log: string[] = [];
  let present = !o.gone;
  let attempts = 0;
  const root = {
    removeEntry: async (name: string, options: { recursive: boolean }) => {
      log.push(`remove ${name}${options.recursive ? ' recursive' : ''}${inLock ? ' in lock' : ''}`);
      if (!present) throw new DOMException('gone', 'NotFoundError');
      if (o.refuse) throw o.refuse;
      if (o.held?.(attempts++)) throw new DOMException('held', 'NoModificationAllowedError');
      present = false;
    },
  } as unknown as FileSystemDirectoryHandle;
  const deps: DeleteDatabaseDeps = {
    locks: {
      request: (async (name: string, options: LockOptions, callback: () => Promise<unknown>) => {
        log.push(`lock ${name} ${options.mode}`);
        if (o.lockTimesOut) throw new DOMException('signal timed out', 'TimeoutError');
        inLock = true;
        try {
          return await callback();
        } finally {
          inLock = false;
        }
      }) as LockManager['request'],
    },
    root: async () => root,
    waitMs: 10_000,
    retryMs: 50,
    now: () => time,
    sleep: async (ms) => {
      log.push(`wait ${ms}`);
      time += ms;
    },
  };
  return { deps, log, present: () => present };
}

describe('deleting a closed database’s files (ADR 176 decision 4, D57)', () => {
  it('[CMD-53] removes the database’s directory and everything in it, holding Evolu’s lock for it', async () => {
    const f = fakes();
    expect(await deleteDatabaseFiles('cinnabar-abc', f.deps)).toBeNull();
    expect(f.log).toEqual(['lock evolu-leaderlock-cinnabar-abc exclusive', 'remove .cinnabar-abc recursive in lock']);
    expect(f.present()).toBe(false);
    expect(evoluLockName('cinnabar-abc')).toBe('evolu-leaderlock-cinnabar-abc');
  });

  it('[CMD-53] a file still held is tried again, each wait twice the last, until it is let go', async () => {
    const f = fakes({ held: (attempt) => attempt < 3 });
    expect(await deleteDatabaseFiles('db', f.deps)).toBeNull();
    expect(f.log.filter((l) => l.startsWith('wait'))).toEqual(['wait 50', 'wait 100', 'wait 200']);
    expect(f.present()).toBe(false);
  });

  it('[CMD-53] one still held when the wait is over is “held”, and stays whole; the waits stop growing at twenty times the first', async () => {
    const f = fakes({ held: () => true });
    expect(await deleteDatabaseFiles('db', f.deps)).toEqual({ reason: 'held' });
    expect(f.present()).toBe(true);
    const waits = f.log.filter((l) => l.startsWith('wait')).map((l) => Number(l.slice(5)));
    expect(Math.max(...waits)).toBe(1_000);
    expect(waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(10_000);
  });

  it('[CMD-53] a lock another window doesn’t let go of in time is “held”, and nothing is removed', async () => {
    const f = fakes({ lockTimesOut: true });
    expect(await deleteDatabaseFiles('db', f.deps)).toEqual({ reason: 'held' });
    expect(f.log.some((l) => l.startsWith('remove'))).toBe(false);
  });

  it('[CMD-53] any other refusal is the browser’s, given back at once with its error', async () => {
    const error = new DOMException('quota', 'QuotaExceededError');
    const f = fakes({ refuse: error });
    expect(await deleteDatabaseFiles('db', f.deps)).toEqual({ reason: 'refused', error });
    expect(f.log.some((l) => l.startsWith('wait'))).toBe(false);
  });

  it('[CMD-53] a database already gone counts as deleted', async () => {
    expect(await deleteDatabaseFiles('db', fakes({ gone: true }).deps)).toBeNull();
  });
});

describe('an install’s own storage (ADR 209)', () => {
  const root = (entries: [string, 'file' | 'directory'][]) => async () =>
    ({
      entries: async function* () {
        for (const [name, kind] of entries) yield [name, { kind }];
      },
    }) as unknown as FileSystemDirectoryHandle;
  it('[SYNC-21] a database’s `.<name>` directory is this install’s storage; none, or other files, is not', async () => {
    expect(await hasDatabaseFiles(root([['.cinnabar-abc', 'directory']]))).toBe(true);
    expect(await hasDatabaseFiles(root([]))).toBe(false);
    expect(
      await hasDatabaseFiles(
        root([
          ['.stray', 'file'],
          ['cache', 'directory'],
        ]),
      ),
    ).toBe(false);
  });
});
