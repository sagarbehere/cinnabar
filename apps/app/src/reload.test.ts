// [UI-81] The update's reload waits for this window's writes to be stored first, for a bounded time; [UI-73] a start that failed hidden reloads when shown.
import { RELOAD_WRITES_WAIT_MS } from '@cinnabar/ui/logic';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { afterFailedStart, afterWrites, reloadPage, takeReloadMark } from './reload';

/**
 * *Reload to update* through `afterWrites`, its waits moving a clock; `confirmedAt`: when the last write is confirmed
 * (null: never). Says when the hand-over (`apply`) ran, with how many writes waited then, and what was logged.
 */
async function reloadWith(confirmedAt: number | null) {
  let at = 0;
  const unconfirmedWrites = () => (confirmedAt !== null && at >= confirmedAt ? 0 : 2);
  const applied: { at: number; waiting: number }[] = [];
  const logged: number[] = [];
  const updates = afterWrites(
    { onWaiting: () => undefined, apply: async () => void applied.push({ at, waiting: unconfirmedWrites() }) },
    { unconfirmedWrites },
    { wait: async (ms) => void (at += ms), log: (waiting) => void logged.push(waiting) },
  );
  await updates!.apply();
  return { applied, logged };
}

describe('the update’s reload, after this window’s writes ([UI-81])', () => {
  it('[UI-81] hands over only once the writes are confirmed; past the limit it hands over anyway and says how many still wait', async () => {
    expect(await reloadWith(0)).toEqual({ applied: [{ at: 0, waiting: 0 }], logged: [] }); // nothing waiting: at once
    const soon = await reloadWith(400);
    expect([soon.applied.length, soon.applied[0]!.waiting, soon.applied[0]!.at < 500, soon.logged]).toEqual([
      1,
      0,
      true,
      [],
    ]);
    expect(await reloadWith(null)).toEqual({ applied: [{ at: RELOAD_WRITES_WAIT_MS, waiting: 2 }], logged: [2] });
    expect(afterWrites(null, { unconfirmedWrites: () => 0 })).toBeNull(); // a native app: no new versions to apply
  });
});

/** A page loaded hidden, shown for the first time: no hide behind it, none after it yet. */
const firstShowing = { hiddenMs: null, hiddenAgainAt: () => null, hiddenAgain: new Promise<number>(() => undefined) };

describe('a start that failed ([UI-73])', () => {
  /** A page shown or hidden, its store made or not, its showings told by `showAgain`; says what the failed start did. */
  function failedStart(shown: boolean, storeMade = false) {
    const listeners: (() => void)[] = [];
    const did: string[] = [];
    afterFailedStart(
      { life: { shown: () => shown, onShown: (l) => void listeners.push(() => l(firstShowing)) }, storeMade },
      () => void did.push('message'),
      (why) => void did.push(`reload: ${why}`),
    );
    return { did, showAgain: () => listeners.forEach((l) => l()) };
  }

  it('[UI-73] failed while shown: the message at once, and no reload', () => {
    const start = failedStart(true);
    start.showAgain();
    expect(start.did).toEqual(['message']);
  });

  it('[UI-73] failed while hidden (a start in the background): nothing until the page is shown, then one reload, no message', () => {
    const start = failedStart(false);
    expect(start.did).toEqual([]);
    start.showAgain();
    expect(start.did).toEqual(['reload: start-again']);
  });

  it('[UI-73] failed while hidden after its store was made: the message, never a reload that could lose a write', () => {
    const start = failedStart(false, true);
    start.showAgain();
    expect(start.did).toEqual(['message']);
  });
});

/** A page's session storage in memory; `refuses`: every write throws, as a full or blocked one does. */
function session(refuses = false) {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    removeItem: (k: string) => void kept.delete(k),
    setItem: (k: string, v: string) => {
      if (refuses) throw new DOMException('full', 'QuotaExceededError');
      kept.set(k, v);
    },
  };
}

describe('the reason a page reloaded itself (ADR 243 decision 9)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('[UI-113] kept before the reload, read once by the next start, then cleared; a launch has none', () => {
    const reloads: number[] = [];
    vi.stubGlobal('location', { reload: () => void reloads.push(1) });
    const s = session();
    expect(takeReloadMark(s)).toBeNull(); // a launch
    reloadPage('join', s);
    expect([reloads.length, takeReloadMark(s), takeReloadMark(s)]).toEqual([1, 'join', null]);
  });

  it('[UI-113] a mark 10 s old or more is no reload of this page’s; a storage that refuses still reloads', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const reloads: number[] = [];
    vi.stubGlobal('location', { reload: () => void reloads.push(1) });
    const s = session();
    reloadPage('update', s);
    vi.setSystemTime(1_010_000);
    expect(takeReloadMark(s)).toBeNull();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reloadPage('erase', session(true));
    expect(reloads).toHaveLength(2);
  });
});
