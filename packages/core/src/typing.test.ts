import { describe, expect, it } from 'vitest';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { testCore } from './testing';
import { KEPT_TYPING_DAYS, keepTyping, readKeptTyping, takeKeptTyping, TYPING, typingToRestore, type KeptTyping, type OneAtATime } from './typing';

const DAY = 24 * 60 * 60 * 1000;
const NOW_MS = Date.UTC(2026, 9, 31, 12);
const at = (msAgo: number) => new Date(NOW_MS - msAgo).toISOString();
const now = at(0);
const entry: KeptTyping = { kind: 'entry', window: 'w1', view: 'v1', parent: null, place: 'last', text: 'Buy milk', at: at(DAY) };
const rename: KeptTyping = { kind: 'rename', window: 'w1', view: 'v1', task: 't1', text: 'Plan the trip', at: at(DAY) };
const all = { now, viewExists: () => true, taskExists: () => true };
/** One job at a time, as the app's Web Lock runs them. */
function inTurn(): OneAtATime {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>) => {
    const run = last.then(job, job);
    last = run.catch(() => undefined);
    return run;
  };
}
const kept = (window: string, oneAtATime: OneAtATime = inTurn()) => ({ window, oneAtATime });

describe('text kept while the app is hidden (ADR 175)', () => {
  it('[UI-90] reads what it wrote; anything else (another version’s, a cut-off write, empty text) reads as nothing kept, entry by entry', () => {
    expect(readKeptTyping(entry)).toEqual(entry);
    expect(readKeptTyping(rename)).toEqual(rename);
    expect(readKeptTyping({ ...entry, parent: 'p1', place: { after: 't2' } })).toEqual({ ...entry, parent: 'p1', place: { after: 't2' } });
    expect(readKeptTyping({ ...entry, place: 'first' })).toEqual({ ...entry, place: 'first' });
    for (const bad of [null, 'Buy milk', { ...entry, text: '' }, { ...entry, kind: 'sheet' }, { ...rename, task: null }, { ...entry, at: 'yesterday' }, { ...entry, at: 5 }, { ...entry, view: '' }, { ...entry, parent: 3 }, { ...entry, window: '' }, { ...entry, place: undefined }, { ...entry, place: 'middle' }, { ...entry, place: { after: '' } }]) {
      expect(readKeptTyping(bad)).toBeUndefined();
    }
    expect(TYPING.read([entry, { ...entry, text: '' }, rename])).toEqual([entry, rename]);
    expect(TYPING.read(entry)).toBeUndefined(); // the list's own shape
  });

  it('[UI-90] comes back unless older than 7 days, or its view, its task or its new task’s parent has gone', () => {
    expect(typingToRestore(entry, all)).toEqual(entry);
    expect(typingToRestore({ ...entry, at: at(KEPT_TYPING_DAYS * DAY) }, all)).not.toBeNull(); // 7 days to the ms: still kept
    expect(typingToRestore({ ...entry, at: at(KEPT_TYPING_DAYS * DAY + 1) }, all)).toBeNull();
    expect(typingToRestore(entry, { ...all, viewExists: () => false })).toBeNull();
    expect(typingToRestore(rename, { ...all, taskExists: (id) => id !== 't1' })).toBeNull();
    expect(typingToRestore({ ...entry, parent: 'p1' }, { ...all, taskExists: (id) => id !== 'p1' })).toBeNull();
    expect(typingToRestore(entry, { ...all, taskExists: () => false })).toEqual(entry); // a top-level task needs no parent
    expect(typingToRestore(undefined, all)).toBeNull();
  });

  it('[UI-90] [DATA-13] each window keeps its own; a start takes only what windows that have gone kept, the newest that may come back, once', async () => {
    const t = await testCore();
    const task = await t.task({ title: 'Plan trip' });
    const local = createMemoryLocalState();
    const turn = inTurn();
    const o = (alive: readonly string[]) => ({ now, viewExists: () => true, alive: (w: string) => alive.includes(w), oneAtATime: turn });
    const older: KeptTyping = { ...rename, window: 'w1', task, at: at(2 * DAY) };
    const newer: KeptTyping = { ...entry, window: 'w2', at: at(DAY) };
    await keepTyping(local, kept('w1', turn), older);
    await keepTyping(local, kept('w2', turn), newer);
    await keepTyping(local, kept('w3', turn), { ...entry, window: 'w3', text: 'still open' });
    expect(await takeKeptTyping(t.ctx, local, o(['w1', 'w2', 'w3']))).toBeNull(); // every window still holds its own
    expect(await takeKeptTyping(t.ctx, local, o(['w3']))).toEqual(newer); // w1 and w2 have gone: the newest comes back
    expect(await takeKeptTyping(t.ctx, local, o(['w3']))).toBeNull(); // taken once; w1's older text went with it
    expect(((await local.get('typing')) as KeptTyping[]).map((e) => e.window)).toEqual(['w3']);
    await keepTyping(local, kept('w3', turn), null); // shown again: its own forgotten
    expect(await local.get('typing')).toBeNull();

    await keepTyping(local, kept('w1', turn), { ...older, at: at(30 * DAY) });
    expect(await takeKeptTyping(t.ctx, local, o([]))).toBeNull(); // too old: dropped
    await keepTyping(local, kept('w1', turn), { ...older, task: 'gone' });
    expect(await takeKeptTyping(t.ctx, local, o([]))).toBeNull(); // its task gone
    expect(await local.get('typing')).toBeNull();
  });

  it('[UI-90] two windows writing at once, as switching tabs hides one and shows the other: each keeps or forgets only its own (review F1 of a0302c9)', async () => {
    const yielding = () => {
      const local = createMemoryLocalState();
      return { get: async (k: string) => { const read = await local.get(k); await new Promise((r) => setTimeout(r, 1)); return read; }, set: local.set }; // read, then the other window runs
    };
    const both = async (oneAtATime: OneAtATime) => {
      const local = yielding();
      await keepTyping(local, kept('B', oneAtATime), { ...entry, window: 'B' });
      await Promise.all([keepTyping(local, kept('A', oneAtATime), { ...entry, window: 'A' }), keepTyping(local, kept('B', oneAtATime), null)]); // A hidden, B shown
      return ((await local.get('typing')) as KeptTyping[] | null)?.map((e) => e.window);
    };
    expect(await both(inTurn())).toEqual(['A']);
    expect(await both((job) => job())).not.toEqual(['A']); // without the lock, one write is lost: B's comes back, or A's goes
  });
});

