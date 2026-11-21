// [SYNC-21] ADR 140: where this device keeps its account's recovery phrase. A shell that offers it (`host.ts`): the
// OS's Keychain, through the shell's commands (`src-tauri/src/lib.rs`); a browser, and any other build: localStorage,
// beside the database in the origin's storage. Only `storage.ts` reads or keeps it.
import { invoke } from '@tauri-apps/api/core';
import { readShellMark, shellMarkText, type NativeOs, type ShellMark } from '@cinnabar/core';
import type { Host } from './host';
import { hasDatabaseFiles } from '@cinnabar/storage/evolu/web';

/** Where versions before ADR 140 kept the phrase, and where a browser still does. */
const OWNER_KEY = 'cinnabar:owner';

/** [UI-111] ADR 211: a kept phrase whose install's web-view storage was cleared, the shell's mark still there. */
export interface ClearedPhrase {
  kind: 'cleared';
  phrase: string;
  /** The relay this device synced the account through, as the mark kept it. */
  mark: ShellMark;
  /** The OS, as the screen's words name it. */
  os: NativeOs;
  /** *Start a new account*: the phrase and the mark forgotten, so the start that follows is a first launch's. */
  forget: () => Promise<void>;
}

/** What a start finds: no phrase (a first launch), this install's, or one whose storage was cleared ([UI-111]). */
type FoundPhrase = { kind: 'none' } | { kind: 'kept'; phrase: string } | ClearedPhrase;

/** How the account opens (`openStorage`): new, kept, or ([UI-111]) its phrase reopened on an empty database, syncing through `relay`. */
export type AccountStart =
  { kind: 'none' } | { kind: 'kept'; phrase: string } | { kind: 'reopened'; phrase: string; relay: string };

export interface PhraseStore {
  /** What is kept. A failure to read is an error, never none. */
  read: () => Promise<FoundPhrase>;
  /** Keeps `phrase`, the account this device syncs through `relay` (none: it doesn't sync). */
  keep: (phrase: string, relay: string | null) => Promise<void>;
  /** [UI-111] ADR 211: this device's relay as kept now, for the shell's mark (written only when it differs); nothing without a shell. */
  remember: (relay: string | null) => Promise<void>;
  /** ADR 167 decision 5: calls `listener` when another window of the app keeps a phrase (a join); none where there's one window. */
  onKept?: (listener: () => void) => void;
}

const found = (phrase: string | null | undefined): FoundPhrase =>
  phrase ? { kind: 'kept', phrase } : { kind: 'none' };

export function browserPhrases(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  win?: Pick<Window, 'addEventListener'>,
): PhraseStore {
  return {
    read: async () => found(storage.getItem(OWNER_KEY)),
    keep: async (phrase) => storage.setItem(OWNER_KEY, phrase),
    remember: async () => undefined, // a browser's storage holds the relay beside the phrase: one clearing takes both
    // `storage` fires in the other windows of the origin only, never the one that wrote
    ...(win
      ? {
          onKept: (listener: () => void) =>
            win.addEventListener('storage', (e) => void (e.key === OWNER_KEY && listener())),
        }
      : {}),
  };
}

/** The shell's commands, as `@tauri-apps/api`'s `invoke` calls them. */
export type ShellCall = <T>(
  command: 'read_phrase' | 'keep_phrase' | 'forget_phrase' | 'read_mark' | 'keep_mark' | 'forget_mark',
  args?: Record<string, unknown>,
) => Promise<T>;

/** ADR 209: this install's mark, beside its database, that it keeps its phrase in the keychain. */
const KEYCHAIN_MARK = 'cinnabar:keychain';

class KeychainError extends Error {
  override name = 'KeychainError';
}

/**
 * The Keychain, one item per `origin` (each origin has its own database: the built app's, `tauri dev`'s), and the
 * move out of `localStorage` (`earlier`): a phrase found there is kept in the Keychain, and removed from
 * `localStorage` only once the Keychain returns it. One left there beside the same in the Keychain (a launch stopped
 * between the two) is removed too; a different one is an error, since either may be the account the database holds.
 * ADR 209: a phrase in the Keychain with no storage of this install beside it (no mark, and, for an install from before
 * the mark, no database files: `hasOwnStorage`) is a removed install's, forgotten, so this one starts as a first launch;
 * ADR 211: unless the shell's mark, outside that storage, is there: then the storage was cleared ([UI-111]). `os` names
 * the OS in that screen's words.
 */
export function keychainPhrases(
  call: ShellCall,
  earlier: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>,
  item: { origin: string; os: NativeOs },
  hasOwnStorage: () => Promise<boolean>,
): PhraseStore {
  const { origin, os } = item;
  const readKept = async () => (await call<string | null>('read_phrase', { origin })) ?? undefined;
  const readMark = async () => {
    const text = await call<string | null>('read_mark', { origin });
    return text === null ? null : readShellMark(text);
  };
  /** The relay the shell's mark holds, once read or written: undefined until then, null with no mark. */
  let marked: ShellMark | null | undefined;
  const keepMark = async (relay: string | null) => {
    await call<void>('keep_mark', { origin, text: shellMarkText(relay) });
    marked = { relay };
  };
  // The marks first (review F1 of 5e1afb3): a mark with no phrase is harmless, while a phrase kept with no mark could
  // read as a removed install's if this install's storage were also gone.
  const mark = () => earlier.setItem(KEYCHAIN_MARK, '1');
  const keep = async (phrase: string, relay: string | null) => {
    mark();
    await keepMark(relay);
    await call<void>('keep_phrase', { origin, phrase });
  };
  const forget = async () => {
    await call<void>('forget_phrase', { origin });
    await call<void>('forget_mark', { origin }); // after the phrase: a mark left alone is harmless
  };
  return {
    read: async () => {
      const kept = await readKept();
      const old = earlier.getItem(OWNER_KEY);
      if (kept) {
        if (old && old !== kept)
          throw new KeychainError('The Keychain and this app’s storage hold different recovery phrases.');
        if (!old && earlier.getItem(KEYCHAIN_MARK) === null && !(await hasOwnStorage())) {
          const shell = await readMark();
          if (shell) return { kind: 'cleared', phrase: kept, mark: shell, os, forget };
          await call<void>('forget_phrase', { origin });
          return { kind: 'none' };
        }
        mark(); // an install from before the mark, or one moved from localStorage (review F2 of 5e1afb3)
        if (old) earlier.removeItem(OWNER_KEY);
        return { kind: 'kept', phrase: kept };
      }
      if (!old) return { kind: 'none' };
      await keep(old, null); // from before ADR 140, the relay beside it: `remember` brings the shell's mark in line
      if ((await readKept()) !== old) throw new KeychainError('The Keychain didn’t keep the recovery phrase.');
      earlier.removeItem(OWNER_KEY);
      return { kind: 'kept', phrase: old };
    },
    keep,
    remember: async (relay) => {
      if (marked === undefined) marked = await readMark();
      if (marked === null || marked.relay !== relay) await keepMark(relay);
    },
  };
}

/** This build's place for the phrase: the Keychain where the shell has its commands (R-443, `host.ts`), else `localStorage`. */
export const devicePhrases = (host: Pick<Host, 'keychain'>, origin: string): PhraseStore =>
  host.keychain
    ? keychainPhrases(invoke, localStorage, { origin, os: host.keychain }, () =>
        hasDatabaseFiles(() => navigator.storage.getDirectory()),
      )
    : browserPhrases(localStorage, window);
