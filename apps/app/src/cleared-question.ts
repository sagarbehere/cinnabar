// [UI-111] ADR 211: the cleared storage's question. The start (`openStorage`) waits on `ask` while the screen
// (`ClearedStorage.vue`, through `shown`) offers the account back through the mark's relay, or a new account.
import { clearedStorageText } from '@cinnabar/core';
import { shallowRef, type ShallowRef } from 'vue';
import type { AccountStart, ClearedPhrase } from './account-key';

/** What the screen shows while the start waits: its words and its two answers (`reopen` only beside a relay). */
interface ClearedShown {
  text: string;
  reopen: (() => void) | null;
  startOver: () => void;
}

interface ClearedQuestion {
  /** The question while it is asked; null before and once answered. */
  shown: ShallowRef<ClearedShown | null>;
  /** Asks, then answers the start: the phrase reopened through the mark's relay, or a first launch once both are forgotten. */
  ask: (found: ClearedPhrase) => Promise<AccountStart>;
}

export function createClearedQuestion(): ClearedQuestion {
  const shown = shallowRef<ClearedShown | null>(null);
  const ask = (found: ClearedPhrase) =>
    new Promise<AccountStart>((resolve, reject) => {
      const { relay } = found.mark;
      // One answer: the first click takes the question down, and a click after it (a double tap's second, from the
      // screen as drawn before it went) finds it gone and runs nothing.
      const once = (run: () => void) => () => {
        if (shown.value !== question) return;
        shown.value = null;
        run();
      };
      const question: ClearedShown = {
        text: clearedStorageText(found.os, found.mark),
        reopen: relay === null ? null : once(() => resolve({ kind: 'reopened', phrase: found.phrase, relay })),
        startOver: once(() => void found.forget().then(() => resolve({ kind: 'none' }), reject)), // a failure stops the start, as any failure to read the phrase does
      };
      shown.value = question;
    });
  return { shown, ask };
}
