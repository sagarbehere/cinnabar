import { describe, expect, it } from 'vitest';
import { browserPhrases, keychainPhrases, type ShellCall } from './account-key';

// [SYNC-21] ADR 140: the phrase in the Keychain (the shell's commands faked), and the move out of localStorage.

const OLD = 'cinnabar:owner';

function setUp(o: { keychain?: string; local?: string; keeps?: boolean; denied?: boolean } = {}) {
  let keychain = o.keychain ?? null;
  const local = new Map<string, string>(o.local ? [[OLD, o.local]] : []);
  const call: ShellCall = async <T>(command: string, args?: Record<string, unknown>) => {
    if (o.denied) throw new Error('User canceled the operation.');
    expect(args?.['origin']).toBe('tauri://localhost'); // one item per origin, each with its own database
    if (command === 'keep_phrase' && o.keeps !== false) keychain = String(args?.['phrase']);
    return (command === 'read_phrase' ? keychain : undefined) as T;
  };
  const earlier = { getItem: (k: string) => local.get(k) ?? null, removeItem: (k: string) => void local.delete(k) };
  return { store: keychainPhrases(call, earlier, 'tauri://localhost'), keychain: () => keychain, local: () => local.get(OLD) };
}

describe('the recovery phrase in the Keychain (ADR 140)', () => {
  it('[SYNC-21] keeps and reads the phrase; none kept reads as none', async () => {
    const t = setUp();
    expect(await t.store.read()).toBeUndefined();
    await t.store.keep('a phrase');
    expect([await t.store.read(), t.keychain()]).toEqual(['a phrase', 'a phrase']);
  });

  it('[SYNC-21] a phrase in localStorage moves to the Keychain, and leaves localStorage only once the Keychain returns it', async () => {
    const t = setUp({ local: 'old phrase' });
    expect(await t.store.read()).toBe('old phrase');
    expect([t.keychain(), t.local()]).toEqual(['old phrase', undefined]);

    const lost = setUp({ local: 'old phrase', keeps: false }); // the Keychain didn't keep it
    await expect(lost.store.read()).rejects.toThrow('The Keychain didn’t keep the recovery phrase.');
    expect(lost.local()).toBe('old phrase');
  });

  it('[SYNC-21] a copy left in localStorage beside the same phrase in the Keychain goes; a different one is an error, and both stay', async () => {
    const same = setUp({ keychain: 'kept', local: 'kept' });
    expect([await same.store.read(), same.local()]).toEqual(['kept', undefined]);
    const other = setUp({ keychain: 'kept', local: 'another' });
    await expect(other.store.read()).rejects.toThrow('The Keychain and this app’s storage hold different recovery phrases.');
    expect([other.keychain(), other.local()]).toEqual(['kept', 'another']);
  });

  it('[SYNC-21] a Keychain that refuses is an error, never "no phrase": that would open a new account', async () => {
    const t = setUp({ local: 'old phrase', denied: true });
    await expect(t.store.read()).rejects.toThrow('User canceled');
    expect(t.local()).toBe('old phrase');
  });

  it('[SYNC-21] a browser keeps it in localStorage', async () => {
    const local = new Map<string, string>();
    const store = browserPhrases({ getItem: (k) => local.get(k) ?? null, setItem: (k, v) => void local.set(k, v) });
    expect(await store.read()).toBeUndefined();
    await store.keep('a phrase');
    expect([await store.read(), local.get(OLD)]).toEqual(['a phrase', 'a phrase']);
  });
});
