import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browserPhrases } from './account-key';

// [VIEW-02] ADR 083: a new account's recovery phrase is kept only once the account is set up.

const synced: string[] = [];
let relay: unknown;
vi.mock('@cinnabar/storage/evolu/web', () => ({
  openEvoluWeb: vi.fn(async (o: { mnemonic?: string }) => ({
    adapter: {}, localState: { get: async () => relay, set: async () => {} }, mnemonic: o.mnemonic ?? 'new phrase', syncThrough: (url: string) => void synced.push(url),
  })),
}));

const stored = new Map<string, string>();
const phrases = browserPhrases({ getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
beforeEach(() => {
  stored.clear();
  synced.length = 0;
  relay = undefined;
});

describe('opening the account (ADR 083)', () => {
  it('[VIEW-02] a new account is created, but its phrase is kept only by keep(): a first launch that stops before then starts again as new', async () => {
    const { openStorage } = await import('./storage');
    const first = await openStorage(() => {}, phrases);
    expect(first.created).toBe(true);
    expect(stored.size).toBe(0); // interrupted here: nothing kept
    expect((await openStorage(() => {}, phrases)).created).toBe(true);
    await first.keep();
    const again = await openStorage(() => {}, phrases);
    expect([again.created, again.mnemonic]).toEqual([false, 'new phrase']);
    await again.keep(); // keeping an account that was opened changes nothing
    expect([...stored.values()]).toEqual(['new phrase']);
  });
});

describe('syncing (ADR 137 decision 2)', () => {
  it('[SYNC-15] [SYNC-19] [SYNC-04] the account syncs through this device’s relay; with none set, or one that isn’t a relay, it stays local-only', async () => {
    const { openStorage } = await import('./storage');
    await openStorage(() => {}, phrases);
    relay = 'ws://sync.example.com'; // stored by another version: not one
    await openStorage(() => {}, phrases);
    expect(synced).toEqual([]);
    relay = 'wss://sync.example.com';
    await openStorage(() => {}, phrases);
    expect(synced).toEqual(['wss://sync.example.com']);
  });
});
