import { DAY_MS } from './clock';
import { describe, expect, it } from 'vitest';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { testCore, windowsLocalState } from './testing';
import {
  KEPT_TYPING_DAYS,
  keepTyping,
  readKeptTyping,
  takeKeptTyping,
  TYPING,
  typingToRestore,
  type KeptTyping,
} from './typing';

const NOW_MS = Date.UTC(2026, 9, 31, 12);
const at = (msAgo: number) => new Date(NOW_MS - msAgo).toISOString();
const now = at(0);
const entry: KeptTyping = {
  kind: 'entry',
  window: 'w1',
  view: 'v1',
  parent: null,
  place: 'last',
  text: 'Buy milk',
  at: at(DAY_MS),
};
const rename: KeptTyping = {
  kind: 'rename',
  window: 'w1',
  view: 'v1',
  task: 't1',
  text: 'Plan the trip',
  at: at(DAY_MS),
};
const all = { now, viewExists: () => true, taskExists: () => true };
describe('text kept while the app is hidden (ADR 175)', () => {
  it('[UI-90] [CMD-27] [CMD-29] reads what it wrote; anything else (another version’s, a cut-off write, empty text) reads as nothing kept, entry by entry', () => {
    expect(readKeptTyping(entry)).toEqual(entry);
    expect(readKeptTyping(rename)).toEqual(rename);
    expect(readKeptTyping({ ...entry, parent: 'p1', place: { after: 't2' } })).toEqual({
      ...entry,
      parent: 'p1',
      place: { after: 't2' },
    });
    expect(readKeptTyping({ ...entry, place: 'first' })).toEqual({ ...entry, place: 'first' });
    expect(readKeptTyping({ ...entry, previous: 't3' })).toEqual({ ...entry, previous: 't3' }); // [CMD-27] B-170: the task Tab nests under
    for (const previous of ['', 7, null]) expect(readKeptTyping({ ...entry, previous })).toEqual(entry); // one that doesn't read: none, the text kept
    expect(readKeptTyping({ ...entry, group: 'o1' })).toEqual({ ...entry, group: 'o1' }); // [VIEW-18] B-166: its group
    expect(readKeptTyping({ ...entry, group: '' })).toEqual({ ...entry, group: '' }); // "No value"
    for (const group of [7, null]) expect(readKeptTyping({ ...entry, group })).toEqual(entry);
    for (const bad of [
      null,
      'Buy milk',
      { ...entry, text: '' },
      { ...entry, kind: 'sheet' },
      { ...rename, task: null },
      { ...entry, at: 'yesterday' },
      { ...entry, at: 5 },
      { ...entry, view: '' },
      { ...entry, parent: 3 },
      { ...entry, window: '' },
      { ...entry, place: undefined },
      { ...entry, place: 'middle' },
      { ...entry, place: { after: '' } },
    ]) {
      expect(readKeptTyping(bad)).toBeUndefined();
    }
    expect(TYPING.read([entry, { ...entry, text: '' }, rename])).toEqual([entry, rename]);
    expect(TYPING.read(entry)).toBeUndefined(); // the list's own shape
  });

  it('[UI-90] comes back unless older than 7 days, or its view, its task or its new task’s parent has gone', () => {
    expect(typingToRestore(entry, all)).toEqual(entry);
    expect(typingToRestore({ ...entry, at: at(KEPT_TYPING_DAYS * DAY_MS) }, all)).not.toBeNull(); // 7 days to the ms: still kept
    expect(typingToRestore({ ...entry, at: at(KEPT_TYPING_DAYS * DAY_MS + 1) }, all)).toBeNull();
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
    const o = (alive: readonly string[]) => ({ now, viewExists: () => true, alive: (w: string) => alive.includes(w) });
    const older: KeptTyping = { ...rename, window: 'w1', task, at: at(2 * DAY_MS) };
    const newer: KeptTyping = { ...entry, window: 'w2', at: at(DAY_MS) };
    await keepTyping(local, 'w1', older);
    await keepTyping(local, 'w2', newer);
    await keepTyping(local, 'w3', { ...entry, window: 'w3', text: 'still open' });
    expect(await takeKeptTyping(t.ctx, local, o(['w1', 'w2', 'w3']))).toBeNull(); // every window still holds its own
    expect(await takeKeptTyping(t.ctx, local, o(['w3']))).toEqual(newer); // w1 and w2 have gone: the newest comes back
    expect(await takeKeptTyping(t.ctx, local, o(['w3']))).toBeNull(); // taken once; w1's older text went with it
    expect(((await local.get('typing')) as KeptTyping[]).map((e) => e.window)).toEqual(['w3']);
    await keepTyping(local, 'w3', null); // shown again: its own forgotten
    expect(await local.get('typing')).toBeNull();

    await keepTyping(local, 'w1', { ...older, at: at(30 * DAY_MS) });
    expect(await takeKeptTyping(t.ctx, local, o([]))).toBeNull(); // too old: dropped
    await keepTyping(local, 'w1', { ...older, task: 'gone' });
    expect(await takeKeptTyping(t.ctx, local, o([]))).toBeNull(); // its task gone
    expect(await local.get('typing')).toBeNull();
  });

  it('[UI-90] [UI-113] nothing typed and nothing of its own kept writes nothing, as the page hides and shows on every unlock (ADR 233)', async () => {
    const local = createMemoryLocalState();
    const writes: unknown[] = [];
    const counted = { ...local, set: (key: string, value: unknown) => (writes.push(value), local.set(key, value)) };
    await keepTyping(counted, 'w1', null); // hidden with nothing typed
    await keepTyping(counted, 'w1', null); // shown again
    expect(writes).toEqual([]);
    await keepTyping(counted, 'w1', { ...entry, window: 'w1' }); // hidden with text typed: kept
    await keepTyping(counted, 'w1', null); // shown again: forgotten
    await keepTyping(counted, 'w1', null); // and once more: nothing left to forget
    expect(writes).toHaveLength(2);
  });

  it('[UI-90] two windows writing at once, as switching tabs hides one and shows the other: each keeps or forgets only its own (review F1 of a0302c9)', async () => {
    const both = async (local: ReturnType<typeof windowsLocalState>) => {
      await keepTyping(local, 'B', { ...entry, window: 'B' });
      await Promise.all([keepTyping(local, 'A', { ...entry, window: 'A' }), keepTyping(local, 'B', null)]); // A hidden, B shown
      return ((await local.get('typing')) as KeptTyping[] | null)?.map((e) => e.window);
    };
    expect(await both(windowsLocalState())).toEqual(['A']);
    expect(await both(windowsLocalState({}, { unlocked: true }))).not.toEqual(['A']); // without the lock, one write is lost: B's comes back, or A's goes
  });
});
