// [SYNC-21] ADR 140: where this device keeps its account's recovery phrase. A shell that offers it (`host.ts`): the
// OS's Keychain, through the shell's two commands (`src-tauri/src/lib.rs`); a browser, and any other build: localStorage,
// beside the database in the origin's storage. Only `storage.ts` reads or keeps it.
import { invoke } from '@tauri-apps/api/core';
import type { Host } from './host';
import { hasDatabaseFiles } from '@cinnabar/storage/evolu/web';

/** Where versions before ADR 140 kept the phrase, and where a browser still does. */
const OWNER_KEY = 'cinnabar:owner';

export interface PhraseStore {
  /** The kept phrase, or undefined when none is kept yet (a first launch). A failure to read is an error, never none. */
  read: () => Promise<string | undefined>;
  keep: (phrase: string) => Promise<void>;
  /** ADR 167 decision 5: calls `listener` when another window of the app keeps a phrase (a join); none where there's one window. */
  onKept?: (listener: () => void) => void;
}

export function browserPhrases(storage: Pick<Storage, 'getItem' | 'setItem'>, win?: Pick<Window, 'addEventListener'>): PhraseStore {
  return {
    read: async () => storage.getItem(OWNER_KEY) ?? undefined,
    keep: async (phrase) => storage.setItem(OWNER_KEY, phrase),
    // `storage` fires in the other windows of the origin only, never the one that wrote
    ...(win ? { onKept: (listener: () => void) => win.addEventListener('storage', (e) => void (e.key === OWNER_KEY && listener())) } : {}),
  };
}

/** The shell's commands, as `@tauri-apps/api`'s `invoke` calls them. */
export type ShellCall = <T>(command: 'read_phrase' | 'keep_phrase' | 'forget_phrase', args?: Record<string, unknown>) => Promise<T>;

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
 * the mark, no database files: `hasOwnStorage`) is a removed install's, forgotten, so this one starts as a first launch.
 */
export function keychainPhrases(call: ShellCall, earlier: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>, origin: string, hasOwnStorage: () => Promise<boolean>): PhraseStore {
  const readKept = async () => (await call<string | null>('read_phrase', { origin })) ?? undefined;
  // The mark first (review F1 of 5e1afb3): a mark with no phrase is harmless, while a phrase kept with no mark could
  // read as a removed install's if this install's storage were also gone.
  const mark = () => earlier.setItem(KEYCHAIN_MARK, '1');
  const keep = async (phrase: string) => {
    mark();
    await call<void>('keep_phrase', { origin, phrase });
  };
  return {
    read: async () => {
      const kept = await readKept();
      const old = earlier.getItem(OWNER_KEY);
      if (kept) {
        if (old && old !== kept) throw new KeychainError('The Keychain and this app’s storage hold different recovery phrases.');
        if (!old && earlier.getItem(KEYCHAIN_MARK) === null) {
          if (!(await hasOwnStorage())) {
            await call<void>('forget_phrase', { origin });
            return undefined;
          }
        }
        mark(); // an install from before the mark, or one moved from localStorage (review F2 of 5e1afb3)
        if (old) earlier.removeItem(OWNER_KEY);
        return kept;
      }
      if (!old) return undefined;
      await keep(old);
      if ((await readKept()) !== old) throw new KeychainError('The Keychain didn’t keep the recovery phrase.');
      earlier.removeItem(OWNER_KEY);
      return old;
    },
    keep,
  };
}

/** This build's place for the phrase: the Keychain where the shell has its commands (R-443, `host.ts`), else `localStorage`. */
export const devicePhrases = (host: Pick<Host, 'keychain'>, origin: string): PhraseStore =>
  host.keychain ? keychainPhrases(invoke, localStorage, origin, () => hasDatabaseFiles(() => navigator.storage.getDirectory())) : browserPhrases(localStorage, window);
