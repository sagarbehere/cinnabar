import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browserPhrases } from './account-key';

// [VIEW-02] ADR 083: a new account's recovery phrase is kept only once the account is set up.

const synced: string[] = [];
let relay: unknown;
const opens: string[] = [];
vi.mock('@cinnabar/storage/evolu/web', () => ({
  isRecoveryPhrase: (p: string) => p.startsWith('joined'),
  openEvoluWeb: vi.fn(async (o: { mnemonic?: string }) => {
    const name = o.mnemonic ?? 'new phrase';
    opens.push(`open ${name}`);
    return {
      adapter: {}, localState: { get: async () => relay, set: async (k: string, v: unknown) => void opens.push(`${name}: ${k} = ${String(v)}`) },
      mnemonic: name, syncThrough: (url: string) => void synced.push(url), dispose: async () => void opens.push(`close ${name}`),
    };
  }),
}));

const stored = new Map<string, string>();
const phrases = browserPhrases({ getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
beforeEach(() => {
  stored.clear();
  synced.length = 0;
  relay = undefined;
  opens.length = 0;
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

describe('joining (ADR 140)', () => {
  it('[UI-23] [SYNC-19] [SYNC-21] [DATA-09] [UI-40] opens the joined account, carries this device’s name and theme, sets the relay and the note to ask the browser in it, closes it, then keeps its phrase', async () => {
    const { joinAccount } = await import('./storage');
    stored.set('cinnabar:owner', 'this device');
    const here = new Map<string, unknown>([['device_label', 'Studio'], ['theme', 'dark'], ['collapsed', ['a']]]);
    await joinAccount({ phrase: ' Joined Words ', relay: 'wss://sync.example.com' }, { current: 'this device', phrases, local: { get: async <T>(k: string) => here.get(k) as T } });
    expect(opens).toEqual([ // this device's name and theme come along; what is collapsed is the account's
      'open joined words', 'joined words: device_label = Studio', 'joined words: theme = dark', 'joined words: relay = wss://sync.example.com', 'joined words: askToKeepData = true', 'close joined words',
    ]);
    expect(stored.get('cinnabar:owner')).toBe('joined words');
  });

  it('[UI-23] refuses words that aren’t a phrase, or a relay that isn’t one, before opening or keeping anything', async () => {
    const { joinAccount } = await import('./storage');
    await expect(joinAccount({ phrase: 'other words', relay: 'wss://sync.example.com' }, { current: 'x', phrases, local: { get: async () => undefined } })).rejects.toThrow('That isn’t a recovery phrase');
    await expect(joinAccount({ phrase: 'joined words', relay: 'sync.example.com' }, { current: 'x', phrases, local: { get: async () => undefined } })).rejects.toThrow('wss://');
    expect([opens, stored.size]).toEqual([[], 0]);
  });
});
