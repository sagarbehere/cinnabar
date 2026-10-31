import { describe, expect, it } from 'vitest';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { testCore } from './testing';
import { KEPT_TYPING_DAYS, keepTyping, readKeptTyping, takeKeptTyping, typingToRestore, type KeptTyping } from './typing';

const DAY = 24 * 60 * 60 * 1000;
const NOW_MS = Date.UTC(2026, 9, 31, 12);
const at = (msAgo: number) => new Date(NOW_MS - msAgo).toISOString();
const now = at(0);
const entry: KeptTyping = { kind: 'entry', view: 'v1', parent: null, text: 'Buy milk', at: at(DAY) };
const rename: KeptTyping = { kind: 'rename', view: 'v1', task: 't1', text: 'Plan the trip', at: at(DAY) };
const all = { now, viewExists: () => true, taskExists: () => true };

describe('text kept while the app is hidden (ADR 175)', () => {
  it('[UI-90] reads what it wrote; anything else (another version’s, a cut-off write, empty text) reads as nothing kept', () => {
    expect(readKeptTyping(entry)).toEqual(entry);
    expect(readKeptTyping(rename)).toEqual(rename);
    expect(readKeptTyping({ ...entry, parent: 'p1' })).toEqual({ ...entry, parent: 'p1' });
    for (const bad of [null, 'Buy milk', { ...entry, text: '' }, { ...entry, kind: 'sheet' }, { ...rename, task: null }, { ...entry, at: 'yesterday' }, { ...entry, at: 5 }, { ...entry, view: '' }, { ...entry, parent: 3 }]) {
      expect(readKeptTyping(bad)).toBeUndefined();
    }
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

  it('[UI-90] [DATA-13] taken once: restored or dropped, the kept copy is forgotten; its task must be live in the account', async () => {
    const t = await testCore();
    const task = await t.task({ title: 'Plan trip' });
    const local = createMemoryLocalState();
    const o = { now, viewExists: () => true };
    const kept: KeptTyping = { ...rename, task };
    await keepTyping(local, kept);
    expect(await takeKeptTyping(t.ctx, local, o)).toEqual(kept);
    expect(await takeKeptTyping(t.ctx, local, o)).toBeNull();
    await keepTyping(local, { ...kept, at: at(30 * DAY) });
    expect(await takeKeptTyping(t.ctx, local, o)).toBeNull(); // too old: dropped
    await keepTyping(local, { ...kept, task: 'gone' });
    expect(await takeKeptTyping(t.ctx, local, o)).toBeNull(); // its task gone
    expect(await local.get('typing')).toBeNull();
  });
});
