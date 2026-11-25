import * as Evolu from '@evolu/common';
import { describe, expect, it } from 'vitest';
import { StorageWriteError } from '../adapter';
import { createEvoluStorage, type WriteHealth } from './adapter';

// ADR 052 (Q72, R-141): Evolu drops a write's completion callback when it can't store the write, and reports it only
// through its error store, which takes errors of every kind. The adapter rejects a write still waiting once a read
// queued after the error is answered, and every write while Evolu refuses the database. The real flow, with SQLite
// failing, is `tests/integration/evolu-write-failure.test.ts`.

/** An Evolu whose writes and barrier reads complete only when the test says, with its error store and refusal. */
function fakeEvolu() {
  const completions: (() => void)[] = [];
  const write = (_table: string, _row: unknown, options?: { onComplete?: () => void }) => {
    if (options?.onComplete) completions.push(options.onComplete);
  };
  const reads: (() => void)[] = [];
  const loadQuery = () => new Promise<unknown[]>((resolve) => reads.push(() => resolve([])));
  const subscribeQuery = () => () => () => undefined;
  const getQueryRows = () => [];
  const store = (initial: unknown) => {
    let value = initial;
    const listeners: (() => void)[] = [];
    return {
      get: () => value,
      subscribe: (l: () => void) => (listeners.push(l), () => void listeners.splice(listeners.indexOf(l), 1)),
      set: (v: unknown) => ((value = v), listeners.forEach((l) => l())),
    };
  };
  const errors = store(null);
  const refusal = store(null);
  const health: WriteHealth = { errors, refusal };
  return {
    storage: createEvoluStorage(
      { upsert: write, update: write, loadQuery, subscribeQuery, getQueryRows } as never,
      health,
      navigator.locks,
    ),
    completeWrites: () => completions.splice(0).forEach((c) => c()),
    answerReads: async () => {
      reads.splice(0).forEach((r) => r());
      await new Promise((next) => setTimeout(next, 0));
    },
    fail: (e: unknown) => errors.set(e),
    refuse: (e: unknown) => refusal.set(e),
  };
}

const task = (c: string) => ({
  type: 'upsert' as const,
  table: 'task' as const,
  id: c.repeat(22),
  values: { title: c },
});

describe('a write Evolu fails to store (R-141)', () => {
  it('[UI-73] a write still waiting when the read after an error is answered is rejected with StorageWriteError, mutate and localState.set alike', async () => {
    const f = fakeEvolu();
    const write = f.storage.adapter.mutate([task('a')]);
    const set = f.storage.localState.set('lastView', 'v');
    const cause = { type: 'UnknownError', error: 'disk full' };
    const checked = Promise.all([
      expect(write).rejects.toMatchObject({ constructor: StorageWriteError, cause }),
      expect(set).rejects.toBeInstanceOf(StorageWriteError),
    ]);
    f.fail(cause);
    await f.answerReads();
    await checked;
  });

  it('[UI-73] once it stops listening (its database closed), the window’s error store, which outlives it, rejects nothing of it (B-74)', async () => {
    const f = fakeEvolu();
    const write = f.storage.adapter.mutate([task('a')]);
    f.storage.stopListening();
    f.fail({ type: 'UnknownError', error: 'the next database’s' });
    await f.answerReads();
    f.completeWrites();
    await expect(write).resolves.toBeUndefined();
  });

  it("[UI-73] an error that isn't the write's (a sync's, another tab's) rejects nothing: the write completes before the read after it", async () => {
    const f = fakeEvolu();
    const write = f.storage.adapter.mutate([task('a')]);
    f.fail({ type: 'UnknownError', error: 'a sync message' });
    f.completeWrites(); // Evolu answers in its queue's order: the write, then the read
    await f.answerReads();
    await expect(write).resolves.toBeUndefined();
  });

  it('[UI-73] a rejected write names the latest error when the read after the first is answered: its own, not an earlier one', async () => {
    const f = fakeEvolu();
    const write = f.storage.adapter.mutate([task('a')]);
    const own = { type: 'UnknownError', error: 'disk full' };
    const checked = expect(write).rejects.toMatchObject({ cause: own });
    f.fail({ type: 'UnknownError', error: 'another tab' });
    f.fail(own);
    await f.answerReads();
    await checked;
  });

  it("[UI-73] a write issued after the error isn't judged by it; nor is one completed before", async () => {
    const f = fakeEvolu();
    const done = f.storage.adapter.mutate([task('a')]);
    f.completeWrites();
    await expect(done).resolves.toBeUndefined();
    const failed = expect(f.storage.adapter.mutate([task('b')])).rejects.toBeInstanceOf(StorageWriteError);
    f.fail({ type: 'UnknownError' });
    const later = f.storage.adapter.mutate([task('c')]);
    await f.answerReads();
    await failed;
    f.completeWrites();
    await expect(later).resolves.toBeUndefined();
  });

  it('[UI-73] a database Evolu refuses answers nothing more: the writes waiting are rejected, and every new one at once', async () => {
    const f = fakeEvolu();
    const waiting = f.storage.adapter.mutate([task('a')]);
    const refusal = { type: 'UnknownError', error: 'refused' };
    f.refuse(refusal);
    await expect(waiting).rejects.toMatchObject({ cause: refusal });
    await expect(f.storage.adapter.mutate([task('b')])).rejects.toBeInstanceOf(StorageWriteError);
    await expect(f.storage.localState.set('lastView', 'v')).rejects.toBeInstanceOf(StorageWriteError);
  });
});

describe('the writes waiting (ADR 233 decision 4)', () => {
  it('[UI-113] counts each write Evolu hasn’t confirmed, this device’s values’ among them, until it does or rejects it', async () => {
    const f = fakeEvolu();
    expect(f.storage.unconfirmedWrites()).toBe(0);
    const write = f.storage.adapter.mutate([task('a')]);
    const set = f.storage.localState.set('lastView', 'v');
    await new Promise((next) => setTimeout(next, 0));
    expect(f.storage.unconfirmedWrites()).toBe(2);
    f.completeWrites();
    await Promise.all([write, set]);
    expect(f.storage.unconfirmedWrites()).toBe(0);
    const refused = f.storage.adapter.mutate([task('b')]);
    await new Promise((next) => setTimeout(next, 0));
    f.refuse({ type: 'SqliteError' });
    await expect(refused).rejects.toBeInstanceOf(StorageWriteError);
    expect(f.storage.unconfirmedWrites()).toBe(0);
  });
});

describe('[DATA-13] a kept value’s read, under the windows’ lock and not (ADR 230)', () => {
  /** An Evolu answering every query at once, recording which reads went to the database; `theme` kept as `themeText`. */
  function counting(oneWindow: boolean, themeText = '"from the database"') {
    const toDatabase: string[] = [];
    const rows = [
      { id: 'x', value: '"kept"', isDeleted: null },
      { id: Evolu.createIdFromString('ui:theme'), value: themeText, isDeleted: null },
    ];
    const evolu = {
      name: `counting-${String(oneWindow)}`,
      loadQuery: async (q: unknown) => {
        if (String(q).includes('WHERE id = ?')) toDatabase.push(String(q));
        return String(q).includes('WHERE id = ?') ? [{ value: themeText }] : rows;
      },
      subscribeQuery: () => () => () => undefined,
      getQueryRows: () => rows,
    };
    const never = { get: () => null, subscribe: () => () => undefined };
    const { localState } = createEvoluStorage(
      evolu as never,
      { errors: never, refusal: never } as never,
      navigator.locks,
      {
        oneWindow,
      },
    );
    return { localState, toDatabase };
  }

  it('[DATA-13] a plain read is the copy’s on every host', async () => {
    for (const oneWindow of [true, false]) {
      const c = counting(oneWindow);
      await c.localState.get('theme');
      expect(c.toDatabase).toEqual([]);
    }
  });

  it('[DATA-13] under the lock: the database’s where the app may have several windows, the copy’s where it has one', async () => {
    const several = counting(false);
    await several.localState.oneAtATime(() => several.localState.get('theme'));
    expect(several.toDatabase).toHaveLength(1);
    const one = counting(true);
    await one.localState.oneAtATime(() => one.localState.get('theme'));
    expect(one.toDatabase).toEqual([]);
    await several.localState.get('theme'); // the lock let go: the copy again
    expect(several.toDatabase).toHaveLength(1);
  });

  it('[DATA-13] a kept value whose text isn’t JSON (a damaged row) reads as unset, from the copy and under the lock, never rejecting', async () => {
    for (const oneWindow of [true, false]) {
      const c = counting(oneWindow, '{not json');
      expect(await c.localState.get('theme')).toBeUndefined();
      expect(await c.localState.oneAtATime(() => c.localState.get('theme'))).toBeUndefined();
    }
    expect(await counting(false).localState.get('theme')).toBe('from the database');
  });
});
