import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeleteRefusal } from '@cinnabar/storage/evolu/web';
import { ERASE_HELD } from '@cinnabar/core';
import { browserPhrases, type PhraseStore } from './account-key';
import type { EraseNews } from './storage';

// [VIEW-02] ADR 083: a new account's recovery phrase is kept only once the account is set up.

const synced: string[] = [];
/** Each account's local state, by its phrase. */
const kept = new Map<string, Map<string, unknown>>();
const keptBy = (name: string) => kept.get(name) ?? kept.set(name, new Map()).get(name)!;
const opens: string[] = [];
vi.mock('@cinnabar/storage/evolu/web', () => ({
  isRecoveryPhrase: (p: string) => p.startsWith('joined'),
  openEvoluWeb: vi.fn(async (o: { mnemonic?: string }) => {
    const name = o.mnemonic ?? 'new phrase';
    opens.push(`open ${name}`);
    return {
      adapter: {},
      localState: {
        get: async (k: string) => keptBy(name).get(k),
        set: async (k: string, v: unknown) =>
          void (opens.push(`${name}: ${k} = ${JSON.stringify(v)}`), keptBy(name).set(k, v)),
        oneAtATime: <T>(job: () => Promise<T>) => job(),
      },
      mnemonic: name,
      databaseName: `db of ${name}`,
      syncThrough: (url: string) => void synced.push(url),
      dispose: async () => void opens.push(`close ${name}`),
    };
  }),
  deleteDatabaseWeb: vi.fn(async (name: string) => {
    opens.push(`delete ${name}`);
    const thrown = throws.get(name);
    if (thrown) throw thrown;
    return refusals.get(name) ?? null;
  }),
}));
/** [CMD-53] What deleting a database's files answers, by its name: none, deleted. */
const refusals = new Map<string, DeleteRefusal>();
/** …or the error it throws (a browser without the origin-private file system). */
const throws = new Map<string, Error>();

/** A browser's storage is never found cleared ([UI-111] is a native app's): its phrase goes with it. */
const notCleared = async (): Promise<never> => {
  throw new Error('Only a native app finds its storage cleared.');
};
const stored = new Map<string, string>();
const phrases = browserPhrases({
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
});
beforeEach(() => {
  stored.clear();
  synced.length = 0;
  kept.clear();
  opens.length = 0;
  refusals.clear();
  throws.clear();
});

describe('opening the account (ADR 083)', () => {
  it('[VIEW-02] a new account is created, but its phrase is kept only by keep(): a first launch that stops before then starts again as new', async () => {
    const { openStorage } = await import('./storage');
    const first = await openStorage(() => {}, phrases, notCleared, false);
    expect(first.created).toBe(true);
    expect(stored.size).toBe(0); // interrupted here: nothing kept
    expect((await openStorage(() => {}, phrases, notCleared, false)).created).toBe(true);
    await first.keep();
    const again = await openStorage(() => {}, phrases, notCleared, false);
    expect([again.created, again.mnemonic]).toEqual([false, 'new phrase']);
    await again.keep(); // keeping an account that was opened changes nothing
    expect([...stored.values()]).toEqual(['new phrase']);
  });
});

describe('a cleared storage (ADR 211)', () => {
  /** A native app's phrase store that finds its storage cleared, its keeps recorded. */
  function clearedStore(relay: string | null) {
    const keeps: [string, string | null][] = [];
    const store: PhraseStore = {
      read: async () => ({
        kind: 'cleared',
        phrase: 'kept words',
        mark: { relay },
        os: 'iOS',
        forget: async () => undefined,
      }),
      keep: async (phrase, kept) => void keeps.push([phrase, kept]),
      remember: async () => undefined,
    };
    return { store, keeps };
  }

  it('[UI-111] [VIEW-02] asked before anything opens; *Open my account again* opens the phrase, unseeded, syncing through the mark’s relay unpaused, and keeps it again', async () => {
    const { openStorage } = await import('./storage');
    const t = clearedStore('wss://sync.example.com');
    const asked: string[] = [];
    const opened = await openStorage(
      () => {},
      t.store,
      async (cleared) => {
        asked.push(`${cleared.phrase}, opened: ${opens.length}`);
        return { kind: 'reopened', phrase: cleared.phrase, relay: 'wss://sync.example.com' };
      },
      false,
    );
    expect(asked).toEqual(['kept words, opened: 0']);
    expect([opened.mnemonic, opened.created, opened.relay, opened.paused, synced]).toEqual([
      'kept words',
      false,
      'wss://sync.example.com',
      false,
      ['wss://sync.example.com'],
    ]);
    expect(t.keeps).toEqual([]);
    await opened.keep(); // ADR 209's local mark again, and the shell's
    expect(t.keeps).toEqual([['kept words', 'wss://sync.example.com']]);
  });

  it('[UI-111] *Start a new account* is a first launch: a new account, seeded, kept local-only', async () => {
    const { openStorage } = await import('./storage');
    const t = clearedStore(null);
    const opened = await openStorage(
      () => {},
      t.store,
      async () => ({ kind: 'none' }),
      false,
    );
    expect([opened.mnemonic, opened.created, opened.relay, synced]).toEqual(['new phrase', true, null, []]);
    await opened.keep();
    expect(t.keeps).toEqual([['new phrase', null]]);
  });
});

describe('syncing (ADR 137 decision 2)', () => {
  it('[SYNC-15] [SYNC-19] [SYNC-04] the account syncs through this device’s relay; with none set, or one that isn’t a relay, it stays local-only', async () => {
    const { openStorage } = await import('./storage');
    await openStorage(() => {}, phrases, notCleared, false);
    keptBy('new phrase').set('sync', { relay: 'ws://sync.example.com', paused: false }); // stored by another version: not one
    await openStorage(() => {}, phrases, notCleared, false);
    expect(synced).toEqual([]);
    keptBy('new phrase').set('sync', { relay: 'wss://sync.example.com', paused: false });
    await openStorage(() => {}, phrases, notCleared, false);
    expect(synced).toEqual(['wss://sync.example.com']);
  });

  it('[UI-78] [SYNC-04] a device paused stays so when it opens, with no connection; one set up before the relay and the pause were one value reads its old keys (ADR 160)', async () => {
    const { openStorage } = await import('./storage');
    keptBy('new phrase').set('sync', { relay: 'wss://sync.example.com', paused: true });
    expect(await openStorage(() => {}, phrases, notCleared, false)).toMatchObject({
      relay: 'wss://sync.example.com',
      paused: true,
    });
    expect(synced).toEqual([]); // paused: local-only
    kept.set(
      'new phrase',
      new Map<string, unknown>([
        ['relay', 'wss://old.example.com'],
        ['syncPaused', false],
      ]),
    );
    await openStorage(() => {}, phrases, notCleared, false);
    expect(synced).toEqual(['wss://old.example.com']);
  });
});

describe('joining (ADR 140)', () => {
  it('[UI-23] [SYNC-19] [SYNC-21] [DATA-09] [UI-40] [UI-111] opens the joined account, carries this device’s name and theme, sets the relay and the note to ask the browser in it, closes it, then keeps its phrase with that relay', async () => {
    const { joinAccount } = await import('./storage');
    stored.set('cinnabar:owner', 'this device');
    const here = new Map<string, unknown>([
      ['device_label', 'Studio'],
      ['theme', 'dark'],
      ['collapsed', ['a']],
    ]);
    const keeps: (string | null)[] = [];
    const watched = {
      ...phrases,
      keep: async (phrase: string, relay: string | null) => void (keeps.push(relay), await phrases.keep(phrase, relay)),
    };
    await joinAccount(
      { phrase: ' Joined Words ', relay: ' wss://sync.example.com ' },
      { current: 'this device', phrases: watched, local: { get: async (k: string) => here.get(k) }, oneWindow: false },
    );
    expect(keeps).toEqual(['wss://sync.example.com']); // [UI-111] the shell's mark keeps the relay as kept
    expect(opens).toEqual([
      // this device's name and theme come along; what is collapsed is the account's
      'open joined words',
      'joined words: device_label = "Studio"',
      'joined words: theme = "dark"',
      'joined words: sync = {"relay":"wss://sync.example.com","paused":false}',
      'joined words: askToKeepData = true',
      'close joined words',
    ]);
    expect(stored.get('cinnabar:owner')).toBe('joined words');
  });

  it('[UI-23] a joined account this device used before and paused opens unpaused, through the relay just given; a name or theme that doesn’t read isn’t carried (ADR 160)', async () => {
    const { joinAccount, openStorage } = await import('./storage');
    stored.set('cinnabar:owner', 'this device');
    kept.set(
      'joined words',
      new Map<string, unknown>([
        ['sync', { relay: 'wss://old.example.com', paused: true }],
        ['theme', 'light'],
      ]),
    );
    const here = new Map<string, unknown>([
      ['device_label', 'repair'],
      ['theme', 'sepia'],
    ]);
    await joinAccount(
      { phrase: 'joined words', relay: 'wss://sync.example.com' },
      { current: 'this device', phrases, local: { get: async (k: string) => here.get(k) }, oneWindow: false },
    );
    expect(keptBy('joined words').get('theme')).toBe('light');
    expect(keptBy('joined words').has('device_label')).toBe(false);
    expect(await openStorage(() => {}, phrases, notCleared, false)).toMatchObject({
      mnemonic: 'joined words',
      relay: 'wss://sync.example.com',
      paused: false,
    });
    expect(synced).toEqual(['wss://sync.example.com']);
  });

  it('[UI-23] another window of the app keeping a phrase (a join) reloads this one onto that account; another key doesn’t (ADR 167)', async () => {
    const { openStorage, syncAccount } = await import('./storage');
    const win = new EventTarget();
    const listening = browserPhrases(
      { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) },
      win,
    );
    let reloads = 0;
    syncAccount(await openStorage(() => undefined, listening, notCleared, false), listening, {
      copy: async () => undefined,
      reload: () => void (reloads += 1),
      signal: testSignal().signal,
      show: () => undefined,
    });
    const kept = (key: string) => win.dispatchEvent(Object.assign(new Event('storage'), { key }));
    kept('theme');
    expect(reloads).toBe(0);
    kept('cinnabar:owner'); // where a browser keeps the phrase
    expect(reloads).toBe(1);
  });

  it('[UI-23] refuses words that aren’t a phrase, or a relay that isn’t one, before opening or keeping anything', async () => {
    const { joinAccount } = await import('./storage');
    await expect(
      joinAccount(
        { phrase: 'other words', relay: 'wss://sync.example.com' },
        { current: 'x', phrases, local: { get: async () => undefined }, oneWindow: false },
      ),
    ).rejects.toThrow('That isn’t a recovery phrase');
    await expect(
      joinAccount(
        { phrase: 'joined words', relay: 'sync.example.com' },
        { current: 'x', phrases, local: { get: async () => undefined }, oneWindow: false },
      ),
    ).rejects.toThrow('wss://');
    expect([opens, stored.size]).toEqual([[], 0]);
  });
});

/** [CMD-53] D58: the channel between the app's windows, as one window sees it: what it sent, and news from another. */
function testSignal() {
  const sent: EraseNews[] = [];
  let heard: (news: EraseNews) => void = () => undefined;
  return {
    sent,
    hear: (news: EraseNews) => heard(news),
    signal: {
      send: (news: EraseNews) => void sent.push(news),
      listen: (l: (news: EraseNews) => void) => void (heard = l),
    },
  };
}

/** The account this window has open, with this device's name and theme, as `openStorage` gives it. */
const current = () => ({
  oneWindow: false,
  databaseName: 'db of this device',
  dispose: async () => void opens.push('close this device'),
  localState: {
    get: async (k: string) =>
      new Map<string, unknown>([
        ['device_label', 'Studio'],
        ['theme', 'dark'],
        ['collapsed', ['a']],
      ]).get(k),
    set: async () => undefined,
    onChange: () => () => undefined,
    oneAtATime: <T>(job: () => Promise<T>) => job(),
  },
});
const seed = async () => void opens.push('seed');

describe('erasing this device’s data (ADR 176, D58)', () => {
  it('[CMD-53] [DATA-09] makes a new account with this device’s name and theme, tells the other windows, lets go of the old, deletes its files, and only then keeps the new phrase', async () => {
    const { eraseAccount } = await import('./storage');
    stored.set('cinnabar:owner', 'this device');
    const t = testSignal();
    const keptWhen: string[] = [];
    const watched = {
      keep: async (phrase: string, relay: string | null) =>
        void (keptWhen.push(opens.at(-1) ?? ''), await phrases.keep(phrase, relay)),
    };
    expect(await eraseAccount({ current: current(), phrases: watched, signal: t.signal, seed, waitMs: 10 })).toBeNull();
    expect(opens).toEqual([
      'open new phrase',
      'seed',
      'new phrase: device_label = "Studio"',
      'new phrase: theme = "dark"',
      'close new phrase',
      'close this device',
      'delete db of this device',
    ]);
    expect(t.sent).toEqual(['erasing']);
    expect(keptWhen).toEqual(['delete db of this device']); // the old phrase is forgotten only once its data is gone (D56)
    expect(stored.get('cinnabar:owner')).toBe('new phrase');
  });

  it('[CMD-53] old files that can’t be deleted erase nothing: the old phrase stays, the other windows hear so, and the new account’s files go', async () => {
    const { eraseAccount } = await import('./storage');
    stored.set('cinnabar:owner', 'this device');
    refusals.set('db of this device', { reason: 'held' });
    const t = testSignal();
    expect(await eraseAccount({ current: current(), phrases, signal: t.signal, seed, waitMs: 10 })).toEqual({
      reason: 'held',
    });
    expect(t.sent).toEqual(['erasing', 'not-erased']);
    expect(opens.slice(-2)).toEqual(['delete db of this device', 'delete db of new phrase']);
    expect(stored.get('cinnabar:owner')).toBe('this device');
  });

  it('[CMD-53] once this window has let go, nothing is thrown: a delete that throws is the browser’s refusal, and a new account that can’t be deleted again only goes to the console', async () => {
    const { eraseAccount } = await import('./storage');
    stored.set('cinnabar:owner', 'this device');
    const error = new DOMException('The operation failed for an unknown transient reason.', 'UnknownError');
    throws.set('db of this device', error);
    throws.set('db of new phrase', new Error('gone too'));
    const t = testSignal();
    expect(await eraseAccount({ current: current(), phrases, signal: t.signal, seed, waitMs: 10 })).toEqual({
      reason: 'refused',
      error,
    });
    expect(t.sent).toEqual(['erasing', 'not-erased']);
    expect(stored.get('cinnabar:owner')).toBe('this device');
  });

  it('[CMD-53] old files deleted but the new phrase not kept: it says it didn’t finish, the other windows reload, and the new account’s files go', async () => {
    const { eraseAccount } = await import('./storage');
    const error = new Error('The Keychain didn’t keep the recovery phrase.');
    const t = testSignal();
    const end = await eraseAccount({
      current: current(),
      phrases: {
        keep: async () => {
          throw error;
        },
      },
      signal: t.signal,
      seed,
      waitMs: 10,
    });
    expect(end).toEqual({ reason: 'unfinished', error });
    expect(t.sent).toEqual(['erasing', 'not-erased']);
    expect(opens.slice(-2)).toEqual(['delete db of this device', 'delete db of new phrase']);
  });

  it('[CMD-53] a new account that can’t be made changes nothing here: its files go, the old account stays open, and the error is the command’s', async () => {
    const { eraseAccount } = await import('./storage');
    const t = testSignal();
    await expect(
      eraseAccount({
        current: current(),
        phrases,
        signal: t.signal,
        seed: async () => {
          throw new Error('disk full');
        },
        waitMs: 10,
      }),
    ).rejects.toThrow('disk full');
    expect(opens).toEqual(['open new phrase', 'close new phrase', 'delete db of new phrase']);
    expect([t.sent, stored.size]).toEqual([[], 0]);
  });

  it('[DATA-13] ADR 230: the host’s one window is said with every open: the account’s, a join’s, an erase’s new account', async () => {
    const { openStorage, syncAccount } = await import('./storage');
    const { openEvoluWeb } = await import('@cinnabar/storage/evolu/web');
    const calls = vi.mocked(openEvoluWeb).mock.calls;
    const before = calls.length;
    const account = syncAccount(await openStorage(() => undefined, phrases, notCleared, true), phrases, {
      copy: async () => undefined,
      reload: () => undefined,
      signal: testSignal().signal,
      show: () => undefined,
    });
    await account.join('joined words', 'wss://sync.example.com');
    await account.erase(seed);
    expect(calls.slice(before).map(([o]) => o.oneWindow)).toEqual([true, true, true]);
  });

  it('[CMD-53] [UI-73] the account reloads once erased; otherwise it says why nothing was: another window, or the browser’s own words', async () => {
    const { openStorage, syncAccount } = await import('./storage');
    const shown: unknown[] = [];
    let reloads = 0;
    const account = syncAccount(await openStorage(() => undefined, phrases, notCleared, false), phrases, {
      copy: async () => undefined,
      reload: () => void (reloads += 1),
      signal: testSignal().signal,
      show: (p) => void shown.push(p),
    });
    await account.erase(seed);
    expect([reloads, shown]).toEqual([1, []]);
    refusals.set('db of new phrase', { reason: 'held' });
    await account.erase(seed);
    refusals.set('db of new phrase', {
      reason: 'refused',
      error: new DOMException('The object can not be modified.', 'InvalidModificationError'),
    });
    await account.erase(seed);
    expect(shown).toEqual([
      { kind: 'erase-failed', reason: ERASE_HELD },
      { kind: 'erase-failed', reason: 'InvalidModificationError: The object can not be modified.' },
    ]);
    expect(reloads).toBe(1);
    refusals.clear();
    const failing = syncAccount(
      await openStorage(() => undefined, phrases, notCleared, false),
      {
        ...phrases,
        keep: async () => {
          throw new Error('The Keychain didn’t keep the recovery phrase.');
        },
      },
      {
        copy: async () => undefined,
        reload: () => void (reloads += 1),
        signal: testSignal().signal,
        show: (p) => void shown.push(p),
      },
    );
    await failing.erase(seed);
    expect(shown.at(-1)).toEqual({ kind: 'erase-unfinished', reason: 'The Keychain didn’t keep the recovery phrase.' });
  });

  it('[CMD-53] another window erasing: this one lets go of the database and says so, and reloads as it was when nothing was erased', async () => {
    const { openStorage, syncAccount } = await import('./storage');
    const t = testSignal();
    const shown: unknown[] = [];
    let reloads = 0;
    syncAccount(await openStorage(() => undefined, phrases, notCleared, false), phrases, {
      copy: async () => undefined,
      reload: () => void (reloads += 1),
      signal: t.signal,
      show: (p) => void shown.push(p),
    });
    opens.length = 0;
    t.hear('erasing');
    await vi.waitFor(() => expect(opens).toEqual(['close new phrase']));
    expect([shown, reloads]).toEqual([[{ kind: 'erasing-elsewhere' }], 0]);
    t.hear('not-erased');
    expect(reloads).toBe(1);
  });
});
