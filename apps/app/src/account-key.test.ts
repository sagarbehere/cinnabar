import { describe, expect, it } from 'vitest';
import { shellMarkText } from '@cinnabar/core';
import { browserPhrases, keychainPhrases, type ShellCall } from './account-key';

// [SYNC-21] ADR 140: the phrase in the Keychain (the shell's commands faked), and the move out of localStorage.

const OLD = 'cinnabar:owner';

const MARK = 'cinnabar:keychain';

/** `shell`: the shell's mark's text ([UI-111], ADR 211); none by default. */
function setUp(
  o: {
    keychain?: string;
    local?: string;
    keeps?: boolean;
    denied?: boolean;
    marked?: boolean;
    databases?: boolean;
    shell?: string;
  } = {},
) {
  let keychain = o.keychain ?? null;
  let shell = o.shell ?? null;
  const local = new Map<string, string>([
    ...(o.local ? [[OLD, o.local] as const] : []),
    ...((o.marked ?? o.keychain !== undefined) ? [[MARK, '1'] as const] : []),
  ]);
  const calls: string[] = [];
  const call: ShellCall = async <T>(command: string, args?: Record<string, unknown>) => {
    if (o.denied) throw new Error('User canceled the operation.');
    expect(args?.['origin']).toBe('tauri://localhost'); // one item per origin, each with its own database
    calls.push(command);
    if (command === 'keep_phrase' && o.keeps !== false) keychain = String(args?.['phrase']);
    if (command === 'forget_phrase') keychain = null;
    if (command === 'keep_mark') shell = String(args?.['text']);
    if (command === 'forget_mark') shell = null;
    return (command === 'read_phrase' ? keychain : command === 'read_mark' ? shell : undefined) as T;
  };
  const earlier = {
    getItem: (k: string) => local.get(k) ?? null,
    removeItem: (k: string) => void local.delete(k),
    setItem: (k: string, v: string) => void local.set(k, v),
  };
  return {
    store: keychainPhrases(call, earlier, { origin: 'tauri://localhost', os: 'iOS' }, async () => o.databases ?? false),
    keychain: () => keychain,
    shell: () => shell,
    local: () => local.get(OLD),
    marked: () => local.get(MARK) === '1',
    calls,
  };
}

describe('the recovery phrase in the Keychain (ADR 140)', () => {
  it('[SYNC-21] keeps and reads the phrase; none kept reads as none', async () => {
    const t = setUp();
    expect(await t.store.read()).toEqual({ kind: 'none' });
    await t.store.keep('a phrase', null);
    expect([await t.store.read(), t.keychain()]).toEqual([{ kind: 'kept', phrase: 'a phrase' }, 'a phrase']);
  });

  it('[SYNC-21] a phrase in localStorage moves to the Keychain, and leaves localStorage only once the Keychain returns it', async () => {
    const t = setUp({ local: 'old phrase' });
    expect(await t.store.read()).toEqual({ kind: 'kept', phrase: 'old phrase' });
    expect([t.keychain(), t.local()]).toEqual(['old phrase', undefined]);

    const lost = setUp({ local: 'old phrase', keeps: false }); // the Keychain didn't keep it
    await expect(lost.store.read()).rejects.toThrow('The Keychain didn’t keep the recovery phrase.');
    expect(lost.local()).toBe('old phrase');
  });

  it('[SYNC-21] a copy left in localStorage beside the same phrase in the Keychain goes; a different one is an error, and both stay', async () => {
    const same = setUp({ keychain: 'kept', local: 'kept' });
    expect([await same.store.read(), same.local()]).toEqual([{ kind: 'kept', phrase: 'kept' }, undefined]);
    const other = setUp({ keychain: 'kept', local: 'another' });
    await expect(other.store.read()).rejects.toThrow(
      'The Keychain and this app’s storage hold different recovery phrases.',
    );
    expect([other.keychain(), other.local()]).toEqual(['kept', 'another']);
  });

  it('[SYNC-21] a Keychain that refuses is an error, never "no phrase": that would open a new account', async () => {
    const t = setUp({ local: 'old phrase', denied: true });
    await expect(t.store.read()).rejects.toThrow('User canceled');
    expect(t.local()).toBe('old phrase');
  });

  it('[SYNC-21] ADR 209: a phrase a removed install left in the Keychain, with no storage of this install beside it, is forgotten: a first launch', async () => {
    const reinstalled = setUp({ keychain: 'old account', marked: false, databases: false });
    expect(await reinstalled.store.read()).toEqual({ kind: 'none' });
    expect([reinstalled.keychain(), reinstalled.calls]).toEqual([null, ['read_phrase', 'read_mark', 'forget_phrase']]); // no shell mark: a reinstall
    await reinstalled.store.keep('new account', null); // the new account's, kept with this install's marks
    expect([await reinstalled.store.read(), reinstalled.marked(), reinstalled.shell()]).toEqual([
      { kind: 'kept', phrase: 'new account' },
      true,
      shellMarkText(null),
    ]);
  });

  it('[SYNC-21] ADR 209: an install from before the mark, its database’s files beside it, keeps its phrase and gets the mark; a marked one is never asked', async () => {
    const before = setUp({ keychain: 'kept', marked: false, databases: true });
    expect([await before.store.read(), before.marked(), before.calls]).toEqual([
      { kind: 'kept', phrase: 'kept' },
      true,
      ['read_phrase'],
    ]);
    const marked = setUp({ keychain: 'kept', marked: true, databases: false }); // a joined device before its first sync: its mark says it's this install's
    expect(await marked.store.read()).toEqual({ kind: 'kept', phrase: 'kept' });
  });

  it('[SYNC-21] ADR 209 decision 3: a copy in localStorage is this install’s, so its phrase is never forgotten, with no mark or database files (review F3 of 5e1afb3)', async () => {
    const t = setUp({ keychain: 'kept', local: 'kept', marked: false, databases: false });
    expect([await t.store.read(), t.keychain(), t.marked(), t.calls]).toEqual([
      { kind: 'kept', phrase: 'kept' },
      'kept',
      true,
      ['read_phrase'],
    ]);
  });

  it('[SYNC-21] ADR 209: the mark is kept before the phrase, so a keep that fails partway leaves no unmarked phrase (review F1 of 5e1afb3)', async () => {
    const t = setUp({ marked: false, denied: true });
    await expect(t.store.keep('a phrase', null)).rejects.toThrow('User canceled');
    expect(t.marked()).toBe(true);
  });

  it('[UI-111] ADR 211: a phrase with no storage of this install but the shell’s mark beside it: the storage was cleared, nothing forgotten; *Start a new account* forgets both', async () => {
    const t = setUp({
      keychain: 'kept',
      marked: false,
      databases: false,
      shell: shellMarkText('wss://sync.example.com'),
    });
    const found = await t.store.read();
    expect(found).toMatchObject({
      kind: 'cleared',
      phrase: 'kept',
      mark: { relay: 'wss://sync.example.com' },
      os: 'iOS',
    });
    expect([t.keychain(), t.marked(), t.calls]).toEqual(['kept', false, ['read_phrase', 'read_mark']]);
    if (found.kind !== 'cleared') throw new Error('a cleared storage');
    await found.forget();
    expect([t.keychain(), t.shell(), t.calls.slice(2)]).toEqual([null, null, ['forget_phrase', 'forget_mark']]); // the phrase first: a mark left alone is harmless
  });

  it('[UI-111] ADR 211: a phrase is kept with its relay in the shell’s mark, the marks before the phrase', async () => {
    const t = setUp({ marked: false });
    await t.store.keep('joined', 'wss://sync.example.com');
    expect([t.marked(), t.shell(), t.calls]).toEqual([
      true,
      shellMarkText('wss://sync.example.com'),
      ['keep_mark', 'keep_phrase'],
    ]);
  });

  it('[UI-111] ADR 211: `remember` reads the mark once and writes it only when the relay differs, a missing mark included', async () => {
    const t = setUp({ keychain: 'kept' });
    await t.store.remember(null); // an install from before the shell's mark: none yet
    await t.store.remember(null);
    await t.store.remember('wss://sync.example.com');
    await t.store.remember('wss://sync.example.com');
    expect([t.shell(), t.calls]).toEqual([
      shellMarkText('wss://sync.example.com'),
      ['read_mark', 'keep_mark', 'keep_mark'],
    ]);
  });

  it('[SYNC-21] a browser keeps it in localStorage', async () => {
    const local = new Map<string, string>();
    const store = browserPhrases({ getItem: (k) => local.get(k) ?? null, setItem: (k, v) => void local.set(k, v) });
    expect(await store.read()).toEqual({ kind: 'none' });
    await store.keep('a phrase', 'wss://sync.example.com');
    expect([await store.read(), local.get(OLD)]).toEqual([{ kind: 'kept', phrase: 'a phrase' }, 'a phrase']);
  });
});
