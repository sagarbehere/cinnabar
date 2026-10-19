// [UI-40] The browser's half of keeping the data (ADR 148): what it says now, and asking it. Only where the data
// lasts at all: the desktop app keeps it like any app, and a window that can't store has [UI-73]'s banner instead.
import type { KeepState } from '@cinnabar/core';

export interface DataKeeping {
  /** The browser's answer now: `refused` once it said no, by its permission or this launch's last ask. */
  read: () => Promise<KeepState>;
  /** Asks the browser; Firefox may wait for the person's answer. */
  ask: () => Promise<KeepState>;
}

/** What the app uses of `navigator.storage` and `navigator.permissions`. */
export interface BrowserStorage {
  persisted: () => Promise<boolean>;
  persist: () => Promise<boolean>;
}
export interface BrowserPermissions {
  query: (descriptor: { name: 'persistent-storage' }) => Promise<{ state: string }>;
}

export function browserKeeping(storage: BrowserStorage, permissions: BrowserPermissions | undefined): DataKeeping {
  let refusedThisLaunch = false;
  /** Firefox and Chrome know the permission; Safari refuses the query (a `TypeError`), and then only the asks tell. */
  const denied = async () => {
    if (!permissions) return false;
    const answer = await permissions.query({ name: 'persistent-storage' }).then(
      (status) => status.state,
      (error: unknown) => {
        if (error instanceof TypeError) return 'unknown'; // arch-exception(catch-to-fallback): a browser that doesn't know the permission says nothing about it ([UI-40])
        throw error;
      },
    );
    return answer === 'denied';
  };
  const read = async (): Promise<KeepState> => {
    if (await storage.persisted()) return 'protected';
    return refusedThisLaunch || (await denied()) ? 'refused' : 'unprotected';
  };
  return {
    read,
    ask: async () => {
      if (await storage.persist()) return 'protected';
      refusedThisLaunch = true;
      return 'refused';
    },
  };
}
